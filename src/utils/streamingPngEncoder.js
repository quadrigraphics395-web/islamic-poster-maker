import { Deflate, Z_SYNC_FLUSH } from "pako";

const PNG_SIGNATURE = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(bytes) {
  let crc = 0xffffffff;
  const table = crc32.table || (crc32.table = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })());
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint32BE(buf, offset, value) {
  buf[offset] = (value >>> 24) & 255;
  buf[offset + 1] = (value >>> 16) & 255;
  buf[offset + 2] = (value >>> 8) & 255;
  buf[offset + 3] = value & 255;
}

function makeChunk(type, data) {
  const typeBytes = new TextEncoder().encode(type);
  const chunk = new Uint8Array(4 + 4 + data.length + 4);
  writeUint32BE(chunk, 0, data.length);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  const crcInput = new Uint8Array(typeBytes.length + data.length);
  crcInput.set(typeBytes);
  crcInput.set(data, typeBytes.length);
  writeUint32BE(chunk, 8 + data.length, crc32(crcInput));
  return chunk;
}

/**
 * Streaming PNG encoder.
 *
 * Accepts RGBA scanlines incrementally via addScanline(), compresses them
 * with pako Deflate, and emits IDAT chunks through the onChunk callback as
 * soon as compressed data is available. No full-frame uncompressed buffer is
 * retained. Only the current deflate window and pending IDAT chunks live in
 * memory at any time.
 *
 * Lifecycle:
 *   1. Construct with { width, height, dpi, onChunk }
 *   2. Call addScanline(rgbaUint8Array) once per row, top to bottom
 *   3. Call finish() to finalize the deflate stream and emit IEND
 *   4. Consume chunks via onChunk (streaming) or toUint8Array()/toBlob() (batch)
 *
 * Errors:
 *   - Throws if width/height are invalid
 *   - Throws if addScanline is called after finish()
 *   - Throws if scanline length != width * 4
 *   - finish() after finish() is a no-op
 */
export class StreamingPngEncoder {
  constructor({ width, height, dpi, onChunk }) {
    if (!Number.isInteger(width) || width < 1) throw new Error("Invalid width");
    if (!Number.isInteger(height) || height < 1) throw new Error("Invalid height");
    if (dpi == null || !Number.isFinite(Number(dpi)) || Number(dpi) <= 0) throw new Error("Invalid DPI");

    this.width = width;
    this.height = height;
    this.dpi = Number(dpi);
    this.rowBytes = width * 4;
    this.onChunk = onChunk || null;

    // Header chunks (emitted once at construction)
    this.chunks = [];
    const signatureChunk = PNG_SIGNATURE;
    this.chunks.push(signatureChunk);
    if (this.onChunk) this.onChunk(signatureChunk);

    const ihdr = new Uint8Array(13);
    writeUint32BE(ihdr, 0, width);
    writeUint32BE(ihdr, 4, height);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // color type RGBA
    ihdr[10] = 0; // compression
    ihdr[11] = 0; // filter
    ihdr[12] = 0; // interlace
    const ihdrChunk = makeChunk("IHDR", ihdr);
    this.chunks.push(ihdrChunk);
    if (this.onChunk) this.onChunk(ihdrChunk);

    const ppm = Math.round(this.dpi / 0.0254);
    const phys = new Uint8Array(9);
    writeUint32BE(phys, 0, ppm);
    writeUint32BE(phys, 4, ppm);
    phys[8] = 1; // metre
    const physChunk = makeChunk("pHYs", phys);
    this.chunks.push(physChunk);
    if (this.onChunk) this.onChunk(physChunk);

    const srgbChunk = makeChunk("sRGB", new Uint8Array([0]));
    this.chunks.push(srgbChunk);
    if (this.onChunk) this.onChunk(srgbChunk);

    // Compressed IDAT chunks. Retained only when no onChunk callback is set;
    // when streaming, each chunk is handed to onChunk immediately and not kept.
    this.idatChunks = [];
    this.rowsWritten = 0;
    this.finished = false;

    this.deflate = new Deflate({ level: 6 });
  }

  /**
   * Drain any compressed output blocks produced by pako since the last drain.
   * Each block is wrapped in an IDAT chunk and either emitted via onChunk or
   * retained in idatChunks for batch retrieval.
   */
  _drainDeflate() {
    if (!this.deflate || !this.deflate.chunks || this.deflate.chunks.length === 0) return;
    for (const block of this.deflate.chunks) {
      const idatChunk = makeChunk("IDAT", block);
      if (this.onChunk) {
        this.onChunk(idatChunk);
      } else {
        this.idatChunks.push(idatChunk);
      }
    }
    this.deflate.chunks.length = 0;
  }

  /**
   * Feed one RGBA scanline. The row is filtered with filter type 0 (None)
   * and pushed through the deflate stream with Z_SYNC_FLUSH so compressed
   * output becomes available immediately for incremental emission.
   */
  addScanline(rgba) {
    if (this.finished) throw new Error("Encoder already finished");
    if (!(rgba instanceof Uint8Array) || rgba.length !== this.rowBytes) {
      throw new Error("Invalid scanline length");
    }
    const filtered = new Uint8Array(this.rowBytes + 1);
    filtered[0] = 0; // filter type None
    filtered.set(rgba, 1);
    this.deflate.push(filtered, Z_SYNC_FLUSH);
    this._drainDeflate();
    this.rowsWritten += 1;
  }

  /**
   * Finalize the deflate stream (Z_FINISH), drain any remaining compressed
   * output as IDAT chunks, emit IEND, and mark finished.
   * Safe to call only once; subsequent calls are no-ops.
   */
  finish() {
    if (this.finished) return;
    this.deflate.push(new Uint8Array(0), true);
    this._drainDeflate();
    // After Z_FINISH, pako places the final compressed block in result (not chunks,
    // which is cleared). Emit it as a final IDAT chunk if present.
    if (this.deflate && this.deflate.result && this.deflate.result.length > 0) {
      const idatChunk = makeChunk("IDAT", this.deflate.result);
      if (this.onChunk) {
        this.onChunk(idatChunk);
      } else {
        this.idatChunks.push(idatChunk);
      }
    }
    this.chunks.push(makeChunk("IEND", new Uint8Array(0)));
    if (this.onChunk) {
      const iendChunk = this.chunks[this.chunks.length - 1];
      this.onChunk(iendChunk);
    }
    this.finished = true;
  }

  /**
   * Assemble all chunks into a single Uint8Array. Retains the complete encoded
   * file in memory - use only for batch/non-streaming scenarios.
   *
   * Chunk order: signature, IHDR, pHYs, sRGB, [IDAT chunks...], IEND
   */
  toUint8Array() {
    if (!this.finished) this.finish();
    // Header chunks end just before IEND (which is the last entry in this.chunks)
    const headerChunks = this.chunks.slice(0, this.chunks.length - 1);
    const iendChunk = this.chunks[this.chunks.length - 1];
    const parts = [...headerChunks, ...this.idatChunks, iendChunk];
    const total = parts.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }

  /**
   * Create a Blob from all chunks. Retains the complete encoded file in memory.
   * Chunk order: signature, IHDR, pHYs, sRGB, [IDAT chunks...], IEND
   */
  toBlob() {
    if (!this.finished) this.finish();
    const headerChunks = this.chunks.slice(0, this.chunks.length - 1);
    const iendChunk = this.chunks[this.chunks.length - 1];
    return new Blob([...headerChunks, ...this.idatChunks, iendChunk], { type: "image/png" });
  }

  /**
   * Release references and mark finished without producing output.
   * Use on cancellation or error to free memory promptly.
   */
  cancel() {
    if (this.finished) return;
    this.finished = true;
    this.deflate = null;
    this.idatChunks = [];
    this.chunks = [];
    this.onChunk = null;
  }
}

export default StreamingPngEncoder;

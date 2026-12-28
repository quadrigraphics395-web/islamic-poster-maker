import assert from "node:assert";
import { test } from "node:test";
import { Inflate } from "pako";
import StreamingPngEncoder from "../../src/utils/streamingPngEncoder.js";

function readUint32BE(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function parsePngChunks(bytes) {
  const chunks = [];
  let offset = 8; // skip signature
  while (offset + 12 <= bytes.length) {
    const len = readUint32BE(bytes, offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + len);
    chunks.push({ type, data });
    offset += 12 + len;
    if (type === "IEND") break;
  }
  return chunks;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function verifyCrc(bytes) {
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len = readUint32BE(bytes, offset);
    const typeStart = offset + 4;
    const crcStored = readUint32BE(bytes, offset + 8 + len);
    const crcInput = new Uint8Array(4 + len);
    crcInput.set(bytes.subarray(typeStart, typeStart + 4));
    crcInput.set(bytes.subarray(offset + 8, offset + 8 + len), 4);
    const crcCalc = crc32(crcInput);
    assert.equal(crcCalc, crcStored, `CRC mismatch for chunk type at offset ${offset}`);
    offset += 12 + len;
    const type = String.fromCharCode(...bytes.subarray(typeStart, typeStart + 4));
    if (type === "IEND") break;
  }
}

test("StreamingPngEncoder produces valid PNG structure", () => {
  const width = 4;
  const height = 2;
  const dpi = 300;
  const encoder = new StreamingPngEncoder({ width, height, dpi });

  const row = new Uint8Array(width * 4);
  for (let x = 0; x < width; x++) {
    row[x * 4] = x * 60;
    row[x * 4 + 1] = 100;
    row[x * 4 + 2] = 200;
    row[x * 4 + 3] = 255;
  }
  encoder.addScanline(row);

  const row2 = new Uint8Array(width * 4);
  for (let x = 0; x < width; x++) {
    row2[x * 4] = 255 - x * 60;
    row2[x * 4 + 1] = 50;
    row2[x * 4 + 2] = 150;
    row2[x * 4 + 3] = 128;
  }
  encoder.addScanline(row2);

  encoder.finish();
  const bytes = encoder.toUint8Array();

  // Signature
  assert.equal(bytes[0], 137);
  assert.equal(bytes[1], 80);
  assert.equal(bytes[2], 78);
  assert.equal(bytes[3], 71);

  // Chunks
  const chunks = parsePngChunks(bytes);
  const types = chunks.map((c) => c.type);
  assert.ok(types.includes("IHDR"), "IHDR missing");
  assert.ok(types.includes("pHYs"), "pHYs missing");
  assert.ok(types.includes("sRGB"), "sRGB missing");
  assert.ok(types.includes("IDAT"), "IDAT missing");
  assert.ok(types.includes("IEND"), "IEND missing");
  assert.equal(types[types.length - 1], "IEND", "IEND not last");

  // IHDR dimensions
  const ihdr = chunks.find((c) => c.type === "IHDR");
  assert.equal(readUint32BE(ihdr.data, 0), width);
  assert.equal(readUint32BE(ihdr.data, 4), height);
  assert.equal(ihdr.data[8], 8); // bit depth
  assert.equal(ihdr.data[9], 6); // color type RGBA

  // pHYs DPI
  const phys = chunks.find((c) => c.type === "pHYs");
  const ppm = readUint32BE(phys.data, 0);
  assert.equal(ppm, Math.round(dpi / 0.0254));
  assert.equal(phys.data[8], 1); // unit = metre

  // All CRCs valid
  verifyCrc(bytes);

  // Rows written
  assert.equal(encoder.rowsWritten, 2);
});

test("StreamingPngEncoder alpha transparency", () => {
  const width = 2;
  const height = 1;
  const encoder = new StreamingPngEncoder({ width, height, dpi: 72 });

  const row = new Uint8Array(width * 4);
  row[0] = 255; row[1] = 0; row[2] = 0; row[3] = 255; // opaque red
  row[4] = 0; row[5] = 255; row[6] = 0; row[7] = 0; // fully transparent green
  encoder.addScanline(row);
  encoder.finish();
  const bytes = encoder.toUint8Array();

  const chunks = parsePngChunks(bytes);
  assert.ok(chunks.some((c) => c.type === "IDAT"), "IDAT missing");
  verifyCrc(bytes);
  assert.equal(encoder.rowsWritten, 1);
});

test("StreamingPngEncoder pHYs at multiple DPI values", () => {
  for (const dpi of [72, 150, 300, 600, 1200]) {
    const encoder = new StreamingPngEncoder({ width: 1, height: 1, dpi });
    encoder.addScanline(new Uint8Array([0, 0, 0, 255]));
    encoder.finish();
    const bytes = encoder.toUint8Array();
    const chunks = parsePngChunks(bytes);
    const phys = chunks.find((c) => c.type === "pHYs");
    const ppm = readUint32BE(phys.data, 0);
    assert.equal(ppm, Math.round(dpi / 0.0254), `pHYs mismatch at ${dpi} DPI`);
    verifyCrc(bytes);
  }
});

test("StreamingPngEncoder rejects invalid dimensions", () => {
  assert.throws(() => new StreamingPngEncoder({ width: 0, height: 10, dpi: 300 }));
  assert.throws(() => new StreamingPngEncoder({ width: -5, height: 10, dpi: 300 }));
  assert.throws(() => new StreamingPngEncoder({ width: 10, height: 0, dpi: 300 }));
  assert.throws(() => new StreamingPngEncoder({ width: 10, height: 10, dpi: 0 }));
  assert.throws(() => new StreamingPngEncoder({ width: 10, height: 10, dpi: -1 }));
});

test("StreamingPngEncoder rejects invalid scanline length", () => {
  const encoder = new StreamingPngEncoder({ width: 2, height: 1, dpi: 300 });
  assert.throws(() => encoder.addScanline(new Uint8Array([0, 0, 0])));
  assert.throws(() => encoder.addScanline(new Uint8Array(10)));
});

test("StreamingPngEncoder throws after finish", () => {
  const encoder = new StreamingPngEncoder({ width: 2, height: 1, dpi: 300 });
  encoder.addScanline(new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255]));
  encoder.finish();
  assert.throws(() => encoder.addScanline(new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255])));
});

test("StreamingPngEncoder finish is idempotent", () => {
  const encoder = new StreamingPngEncoder({ width: 2, height: 1, dpi: 300 });
  encoder.addScanline(new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255]));
  encoder.finish();
  const first = encoder.toUint8Array();
  encoder.finish();
  const second = encoder.toUint8Array();
  assert.equal(first.length, second.length);
  for (let i = 0; i < first.length; i++) assert.equal(first[i], second[i]);
});

test("StreamingPngEncoder onChunk callback receives IDAT chunks incrementally", () => {
  const received = [];
  // Use a larger image so pako produces compressed output with Z_SYNC_FLUSH
  const encoder = new StreamingPngEncoder({ width: 100, height: 10, dpi: 300, onChunk: (chunk) => received.push(chunk) });

  for (let y = 0; y < 10; y++) {
    const row = new Uint8Array(100 * 4);
    for (let i = 0; i < row.length; i++) row[i] = (y * 100 + i) % 256;
    encoder.addScanline(row);
  }
  encoder.finish();

  const idatChunks = received.filter((c) => {
    const type = String.fromCharCode(...c.subarray(4, 8));
    return type === "IDAT";
  });
  assert.ok(idatChunks.length > 0, "No IDAT chunks received via onChunk");
});

test("StreamingPngEncoder deflate stream decompresses to expected scanlines", () => {
  const width = 50;
  const height = 10;
  const encoder = new StreamingPngEncoder({ width, height, dpi: 300 });

  const expected = [];
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(width * 4);
    for (let x = 0; x < width; x++) {
      row[x * 4] = x;
      row[x * 4 + 1] = y;
      row[x * 4 + 2] = 128;
      row[x * 4 + 3] = 255;
    }
    expected.push(row);
    encoder.addScanline(row);
  }
  encoder.finish();
  const bytes = encoder.toUint8Array();

  // Extract IDAT data and decompress
  const chunks = parsePngChunks(bytes);
  const idatData = chunks.filter((c) => c.type === "IDAT").map((c) => c.data);
  const idatBytes = new Uint8Array(idatData.reduce((s, d) => s + d.length, 0));
  let off = 0;
  for (const d of idatData) { idatBytes.set(d, off); off += d.length; }

  const inf = new Inflate();
  inf.push(idatBytes, true);
  const inflated = new Uint8Array(inf.result);
  const rowSize = width * 4 + 1; // filter byte + pixel data
  assert.equal(inflated.length, height * rowSize, "Decompressed size mismatch");

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    assert.equal(inflated[rowOffset], 0, `Filter byte not 0 at row ${y}`);
    for (let i = 0; i < width * 4; i++) {
      assert.equal(inflated[rowOffset + 1 + i], expected[y][i], `Pixel mismatch at row ${y} col ${i}`);
    }
  }
});

test("StreamingPngEncoder cancel releases references", () => {
  const encoder = new StreamingPngEncoder({ width: 2, height: 1, dpi: 300 });
  encoder.addScanline(new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255]));
  encoder.cancel();
  assert.equal(encoder.finished, true);
  assert.equal(encoder.deflate, null);
  assert.equal(encoder.chunks.length, 0);
  assert.equal(encoder.idatChunks.length, 0);
});

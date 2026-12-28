import { JCS_CMYK, JCS_RGB, JCS_YCbCr, loadModule } from "wasm-mozjpeg";

/**
 * Incremental JPEG encoder adapter around the installed `wasm-mozjpeg` module.
 *
 * Verified installed API (wasm-mozjpeg 1.0.0):
 * - `init_compress(width, height, inColorSpace, channels)` returns a pointer to a
 *   reusable row buffer of `width * channels` bytes.
 * - `write_scanlines()` consumes exactly one scanline from that row buffer and
 *   returns `true` on the final scanline.
 * - `onImgChunk(start, length)` fires when the encoder writes a chunk to its
 *   emulated output file. In the installed build the stdio destination buffers
 *   output, so chunks are emitted during `finish_compress()`, not while scanlines
 *   are fed. Incremental *input* is genuine; incremental *compressed output* is
 *   not available with this build. The adapter forwards chunks as they arrive and
 *   documents this honestly.
 * - `finish_compress()` finalizes and destroys the compression state. There is
 *   no cancel/destroy export, so cancellation is cooperative and the WASM
 *   instance is reclaimed by garbage collection.
 *
 * The adapter never retains the uncompressed image: it copies each scanline into
 * the encoder's reusable row buffer and releases it on the next call. It retains
 * compressed chunks until `finish()` (required to produce one file), and the
 * WASM instance allocates a full-size internal buffer at `start_compress()`
 * (measured ~13-16 bytes per pixel in this build), a library constraint
 * documented in docs/RASTER_EXPORT_SYSTEM.md.
 */

const COLOR_SPACES = {
  rgb: { inputSpace: JCS_RGB, channels: 3, outputSpace: JCS_YCbCr },
  cmyk: { inputSpace: JCS_CMYK, channels: 4, outputSpace: JCS_CMYK },
};

/**
 * Build a loader for the browser. The caller supplies the wasm URL (Vite
 * `?url` import) so this module stays free of bundler-specific imports and can
 * be reused in Node tests with a filesystem loader.
 */
export function createBrowserMozjpegLoader(wasmUrl) {
  if (typeof wasmUrl !== "string" || wasmUrl.length === 0) {
    throw new Error("A wasm URL is required to create the browser mozjpeg loader.");
  }
  return async () => loadModule(async (imports) => {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error(`The JPEG encoder wasm could not be loaded (${response.status}).`);
    return WebAssembly.instantiate(await response.arrayBuffer(), imports);
  }, { onStdout: () => {}, onStderr: () => {} });
}

/**
 * Create an incremental JPEG encoder.
 *
 * @param {object} options
 * @param {number} options.width Output width in pixels (positive integer).
 * @param {number} options.height Output height in pixels (positive integer).
 * @param {number} [options.quality=90] Luma quality 1-100 (chroma follows luma).
 * @param {"rgb"|"cmyk"} [options.colorSpace="rgb"] Input/output color space.
 * @param {boolean} [options.optimizeCoding=true] Enable optimal Huffman coding.
 * @param {boolean} [options.progressive=false] Emit sequential (baseline) JPEG.
 * @param {(chunk: Uint8Array) => void} [options.onChunk] Receives compressed chunks.
 * @param {() => Promise<object>} [options.loadMozjpeg] Loads the wasm module.
 *   Required, or provide `wasmUrl` for the browser loader.
 * @returns {Promise<{
 *   addScanline(scanline: Uint8Array|Uint8ClampedArray): boolean,
 *   finish(): Uint8Array,
 *   cancel(): void,
 *   readonly rows: number,
 *   readonly bytes: Uint8Array|null,
 * }>}
 */
export async function createStreamingJpegEncoder(options = {}) {
  const {
    width,
    height,
    quality = 90,
    colorSpace = "rgb",
    optimizeCoding = true,
    progressive = false,
    onChunk,
    loadMozjpeg,
    wasmUrl,
  } = options;

  if (!Number.isInteger(width) || width < 1) throw new Error("JPEG encoder width must be a positive integer.");
  if (!Number.isInteger(height) || height < 1) throw new Error("JPEG encoder height must be a positive integer.");
  if (colorSpace !== "rgb" && colorSpace !== "cmyk") throw new Error("JPEG encoder colorSpace must be 'rgb' or 'cmyk'.");
  const qualityValue = Math.round(quality);
  if (!Number.isInteger(qualityValue) || qualityValue < 1 || qualityValue > 100) {
    throw new Error("JPEG encoder quality must be a whole number from 1 to 100.");
  }

  const resolveLoader = () => {
    if (typeof loadMozjpeg === "function") return loadMozjpeg;
    if (typeof wasmUrl === "string" && wasmUrl.length > 0) return createBrowserMozjpegLoader(wasmUrl);
    throw new Error("createStreamingJpegEncoder requires a loadMozjpeg function or a wasmUrl.");
  };

  const config = COLOR_SPACES[colorSpace];
  const mozjpeg = await resolveLoader()();

  const state = {
    mozjpeg,
    rowPtr: mozjpeg.init_compress(width, height, config.inputSpace, config.channels),
    width,
    height,
    channels: config.channels,
    rowBytes: width * config.channels,
    row: 0,
    finished: false,
    cancelled: false,
    error: null,
    chunkError: null,
    chunks: [],
    bytes: null,
  };

  state.mozjpeg.onImgChunk = (start, length) => {
    if (state.error) return;
    try {
      const chunk = Uint8Array.from(state.mozjpeg.getMemoryUint8View(start, length));
      state.chunks.push(chunk);
      if (onChunk) onChunk(chunk);
    } catch (error) {
      if (!state.chunkError) state.chunkError = error instanceof Error ? error : new Error(String(error));
    }
  };

  state.mozjpeg.cinfo_set_out_color_space(config.outputSpace);
  state.mozjpeg.cinfo_set_quality(qualityValue, -1);
  if (optimizeCoding) state.mozjpeg.cinfo_set_optimize_coding(true);
  if (!progressive) state.mozjpeg.cinfo_disable_progression();
  state.mozjpeg.start_compress();

  const encoder = {
    get rows() { return state.row; },
    get bytes() { return state.bytes; },

    addScanline(scanline) {
      if (state.finished) throw new Error("Cannot feed a scanline after the encoder was finalized.");
      if (state.cancelled) throw new Error("Cannot feed a scanline to a cancelled encoder.");
      if (state.error) throw state.error;
      if (!(scanline instanceof Uint8Array) && !(scanline instanceof Uint8ClampedArray)) {
        throw new Error("Each JPEG scanline must be a Uint8Array or Uint8ClampedArray.");
      }
      if (scanline.length !== state.rowBytes) {
        throw new Error(`Scanline ${state.row} has ${scanline.length} bytes; expected ${state.rowBytes} (${state.width} x ${state.channels} channels).`);
      }
      if (state.row >= state.height) {
        throw new Error(`Too many scanlines: encoder expects ${state.height}, received scanline ${state.row}.`);
      }
      const rowView = state.mozjpeg.getMemoryUint8View(state.rowPtr, state.rowBytes);
      rowView.set(scanline);
      const complete = state.mozjpeg.write_scanlines();
      state.row += 1;
      if (complete && state.row !== state.height) {
        throw new Error(`The encoder reported completion at scanline ${state.row} before reaching ${state.height}.`);
      }
      return complete;
    },

    finish() {
      if (state.finished) throw new Error("Encoder has already been finalized.");
      if (state.cancelled) throw new Error("Cannot finalize a cancelled encoder.");
      if (state.error) throw state.error;
      if (state.row !== state.height) {
        throw new Error(`Cannot finalize: received ${state.row} of ${state.height} scanlines.`);
      }
      try {
        state.mozjpeg.finish_compress();
      } catch (error) {
        state.finished = true;
        state.error = error instanceof Error ? error : new Error(String(error));
        throw state.error;
      }
      state.finished = true;
      if (state.chunkError) throw state.chunkError;
      const total = state.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const result = new Uint8Array(total);
      let offset = 0;
      for (const chunk of state.chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
      }
      state.bytes = result;
      return result;
    },

    cancel() {
      if (state.finished) return;
      state.cancelled = true;
      state.chunks = [];
      state.mozjpeg = null;
    },
  };

  return encoder;
}

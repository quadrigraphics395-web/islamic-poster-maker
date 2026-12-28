import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadModule } from "wasm-mozjpeg";
import sharp from "sharp";
import { createStreamingJpegEncoder } from "./streamingJpegEncoder.js";

const WASM_URL = new URL("../../node_modules/wasm-mozjpeg/mozjpeg.wasm", import.meta.url);

async function loadMozjpeg() {
  return loadModule(async (imports) => {
    const buffer = await readFile(WASM_URL);
    return WebAssembly.instantiate(buffer, imports);
  }, { onStdout: () => {}, onStderr: () => {} });
}

function readUint16BE(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function parseJpegStructure(bytes) {
  assert.equal(bytes[0], 0xff, "JPEG must start with SOI marker");
  assert.equal(bytes[1], 0xd8, "JPEG must start with SOI marker (0xffd8)");
  assert.equal(bytes[bytes.length - 2], 0xff, "JPEG must end with EOI marker prefix");
  assert.equal(bytes[bytes.length - 1], 0xd9, "JPEG must end with EOI marker (0xffd9)");
  let offset = 2;
  let width = null;
  let height = null;
  let components = null;
  let sawFrame = false;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) throw new Error(`Expected marker at offset ${offset}, got 0x${bytes[offset].toString(16)}`);
    const marker = bytes[offset + 1];
    if (marker === 0xd8) { offset += 2; continue; }
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    const length = readUint16BE(bytes, offset + 2);
    if (length < 2 || offset + 2 + length > bytes.length) throw new Error(`Truncated marker at offset ${offset}`);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      sawFrame = true;
      height = readUint16BE(bytes, offset + 5);
      width = readUint16BE(bytes, offset + 7);
      components = bytes[offset + 9];
    }
    if (marker === 0xda) {
      let cursor = offset + 2 + length;
      while (cursor + 1 < bytes.length) {
        if (bytes[cursor] === 0xff) {
          const next = bytes[cursor + 1];
          if (next === 0x00 || (next >= 0xd0 && next <= 0xd7) || next === 0xff) { cursor += 2; continue; }
          offset = cursor;
          break;
        }
        cursor += 1;
      }
      continue;
    }
    offset += 2 + length;
  }
  assert.ok(sawFrame, "JPEG must contain a frame header (SOF)");
  return { width, height, components };
}

function encodeGradient(width, height, { quality = 95, colorSpace = "rgb", loadMozjpeg: loader = loadMozjpeg } = {}) {
  return (async () => {
    const encoder = await createStreamingJpegEncoder({ width, height, quality, colorSpace, loadMozjpeg: loader });
    const row = new Uint8Array(width * (colorSpace === "cmyk" ? 4 : 3));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = x * (colorSpace === "cmyk" ? 4 : 3);
        if (colorSpace === "cmyk") {
          row[offset] = 255 - Math.round((x * 255) / (width - 1));
          row[offset + 1] = 255 - Math.round((y * 255) / (height - 1));
          row[offset + 2] = 128;
          row[offset + 3] = 0;
        } else {
          row[offset] = Math.round((x * 255) / (width - 1));
          row[offset + 1] = Math.round((y * 255) / (height - 1));
          row[offset + 2] = 128;
        }
      }
      encoder.addScanline(row);
    }
    return encoder.finish();
  })();
}

function decodeRgba(jpeg) {
  return sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
}

test("incremental encoder produces a valid JPEG with correct dimensions and pixels", async () => {
  const width = 64, height = 48;
  const jpeg = await encodeGradient(width, height);
  const structure = parseJpegStructure(jpeg);
  assert.equal(structure.width, width);
  assert.equal(structure.height, height);
  assert.equal(structure.components, 3);

  const { data, info } = await decodeRgba(jpeg);
  assert.equal(info.width, width);
  assert.equal(info.height, height);
  assert.equal(info.channels, 3);
  const pixel = (x, y) => [data[y * width * 3 + x * 3], data[y * width * 3 + x * 3 + 1], data[y * width * 3 + x * 3 + 2]];
  assert.ok(Math.abs(pixel(0, 0)[0] - 0) <= 8);
  assert.ok(Math.abs(pixel(0, 0)[1] - 0) <= 8);
  assert.ok(Math.abs(pixel(0, 0)[2] - 128) <= 24);
  assert.ok(Math.abs(pixel(width - 1, height - 1)[0] - 255) <= 12);
  assert.ok(Math.abs(pixel(width - 1, height - 1)[1] - 255) <= 12);
  assert.ok(Math.abs(pixel(width - 1, height - 1)[2] - 128) <= 24);
});

test("incremental encoder preserves scanline order and row identity", async () => {
  const width = 48, height = 40;
  const jpeg = await encodeGradient(width, height, { quality: 100 });
  const { data, info } = await decodeRgba(jpeg);
  assert.equal(info.width, width);
  assert.equal(info.height, height);
  for (let y = 0; y < height; y += 4) {
    const expected = Math.round((y * 255) / (height - 1));
    const green = data[y * width * 3 + 1];
    assert.ok(Math.abs(green - expected) <= 16, `row ${y} green ${green} != expected ${expected}`);
  }
});

test("incremental encoder rejects invalid dimensions, quality, and color space", async () => {
  await assert.rejects(() => createStreamingJpegEncoder({ width: 0, height: 10, loadMozjpeg }), /width must be a positive integer/);
  await assert.rejects(() => createStreamingJpegEncoder({ width: 10, height: 0, loadMozjpeg }), /height must be a positive integer/);
  await assert.rejects(() => createStreamingJpegEncoder({ width: -1, height: 10, loadMozjpeg }), /width must be a positive integer/);
  await assert.rejects(() => createStreamingJpegEncoder({ width: 10.5, height: 10, loadMozjpeg }), /width must be a positive integer/);
  await assert.rejects(() => createStreamingJpegEncoder({ width: 10, height: 10, quality: 0, loadMozjpeg }), /quality must be a whole number/);
  await assert.rejects(() => createStreamingJpegEncoder({ width: 10, height: 10, quality: 101, loadMozjpeg }), /quality must be a whole number/);
  await assert.rejects(() => createStreamingJpegEncoder({ width: 10, height: 10, colorSpace: "yuv", loadMozjpeg }), /colorSpace must be 'rgb' or 'cmyk'/);
});

test("incremental encoder rejects malformed scanline lengths and extra scanlines", async () => {
  const encoder = await createStreamingJpegEncoder({ width: 8, height: 2, loadMozjpeg });
  assert.throws(() => encoder.addScanline(new Uint8Array(7 * 3)), /expected 24/);
  assert.throws(() => encoder.addScanline(new Uint8Array(8 * 4)), /expected 24/);
  assert.throws(() => encoder.addScanline("not a buffer"), /Uint8Array/);
  assert.doesNotThrow(() => encoder.addScanline(new Uint8Array(8 * 3)));
  assert.doesNotThrow(() => encoder.addScanline(new Uint8Array(8 * 3)));
  assert.throws(() => encoder.addScanline(new Uint8Array(8 * 3)), /Too many scanlines/);
  const jpeg = encoder.finish();
  assert.equal(parseJpegStructure(jpeg).height, 2);
});

test("incremental encoder requires the exact scanline count before finalization", async () => {
  const encoder = await createStreamingJpegEncoder({ width: 8, height: 3, loadMozjpeg });
  encoder.addScanline(new Uint8Array(8 * 3));
  encoder.addScanline(new Uint8Array(8 * 3));
  assert.throws(() => encoder.finish(), /received 2 of 3/);
  encoder.addScanline(new Uint8Array(8 * 3));
  const jpeg = encoder.finish();
  assert.equal(parseJpegStructure(jpeg).height, 3);
});

test("incremental encoder forwards compressed chunks and final bytes are complete", async () => {
  const width = 32, height = 24;
  const chunks = [];
  const encoder = await createStreamingJpegEncoder({ width, height, loadMozjpeg, onChunk: (chunk) => chunks.push(chunk) });
  const row = new Uint8Array(width * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      row[x * 3] = x * 8;
      row[x * 3 + 1] = y * 10;
      row[x * 3 + 2] = (x + y) * 3;
    }
    encoder.addScanline(row);
  }
  const jpeg = encoder.finish();
  assert.ok(chunks.length > 0, "expected at least one compressed chunk");
  const concatenated = Uint8Array.from(jpeg);
  assert.equal(concatenated.length, jpeg.length);
  assert.deepEqual(Buffer.from(jpeg), Buffer.concat(chunks.map((c) => Buffer.from(c))));
  assert.equal(jpeg[0], 0xff);
  assert.equal(jpeg[1], 0xd8);
  assert.equal(jpeg[jpeg.length - 2], 0xff);
  assert.equal(jpeg[jpeg.length - 1], 0xd9);
});

test("incremental encoder copies scanline data instead of retaining the input buffer", async () => {
  const width = 16, height = 8;
  const encoder = await createStreamingJpegEncoder({ width, height, loadMozjpeg });
  const row = new Uint8Array(width * 3).fill(7);
  for (let y = 0; y < height; y += 1) encoder.addScanline(row);
  row.fill(200);
  const jpeg = encoder.finish();
  const { data } = await decodeRgba(jpeg);
  // Every row should still be ~7, not 200.
  for (let y = 0; y < height; y += 2) {
    assert.ok(data[y * width * 3] < 40, `expected original row value at row ${y}, got ${data[y * width * 3]}`);
  }
});

test("incremental encoder rejects repeated finalization and handles cancellation", async () => {
  const encoder = await createStreamingJpegEncoder({ width: 8, height: 2, loadMozjpeg });
  encoder.addScanline(new Uint8Array(8 * 3));
  encoder.addScanline(new Uint8Array(8 * 3));
  encoder.finish();
  assert.throws(() => encoder.finish(), /already been finalized/);

  const cancelled = await createStreamingJpegEncoder({ width: 8, height: 4, loadMozjpeg });
  cancelled.addScanline(new Uint8Array(8 * 3));
  cancelled.cancel();
  assert.throws(() => cancelled.addScanline(new Uint8Array(8 * 3)), /cancelled/);
  assert.throws(() => cancelled.finish(), /cancelled/);
  cancelled.cancel();
});

test("incremental encoder produces genuine 4-component CMYK output", async () => {
  const width = 32, height = 24;
  const jpeg = await encodeGradient(width, height, { quality: 90, colorSpace: "cmyk" });
  const structure = parseJpegStructure(jpeg);
  assert.equal(structure.components, 4, "CMYK JPEG must contain 4 components");
  const meta = await sharp(jpeg).metadata();
  assert.equal(meta.width, width);
  assert.equal(meta.height, height);
  assert.equal(meta.channels, 4);
  assert.equal(meta.space, "cmyk");
});

test("incremental encoder emits sequential baseline JPEG", async () => {
  const width = 24, height = 16;
  const jpeg = await encodeGradient(width, height);
  let offset = 2;
  let sawSof0 = false;
  while (offset + 4 <= jpeg.length) {
    if (jpeg[offset] !== 0xff) break;
    const marker = jpeg[offset + 1];
    if (marker === 0xc0) { sawSof0 = true; break; }
    if (marker === 0xc2) throw new Error("Expected baseline JPEG, found progressive SOF2");
    if (marker === 0xd9) break;
    const length = readUint16BE(jpeg, offset + 2);
    offset += 2 + length;
  }
  assert.ok(sawSof0, "Expected baseline SOF0 marker");
});

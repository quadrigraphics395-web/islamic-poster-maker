import test from "node:test";
import assert from "node:assert/strict";
import { addJpegIccProfile, addJpegResolutionMetadata, addPngResolutionMetadata, addPngSrgbMetadata, calculateRasterDimensions, calculateRasterTileBleed, convertPhysicalDimension, MAX_JPEG_DPI, MAX_PNG_DPI, MAX_RASTER_EXPORT_DIMENSION, MAX_RASTER_EXPORT_PIXELS } from "./rasterExport.js";

test("raster dimensions convert inches, millimeters, and centimeters using DPI", () => {
  assert.deepEqual(calculateRasterDimensions({ width: 12, height: 18, unit: "in", dpi: 300, maxPixels: 20_000_000 }), { pixelWidth: 3600, pixelHeight: 5400, widthIn: 12, heightIn: 18, dpi: 300 });
  assert.equal(calculateRasterDimensions({ width: 25.4, height: 50.8, unit: "mm", dpi: 300 }).pixelWidth, 300);
  assert.equal(calculateRasterDimensions({ width: 2.54, height: 5.08, unit: "cm", dpi: 300 }).pixelHeight, 600);
  assert.equal(calculateRasterDimensions({ width: 96, height: 192, unit: "px", dpi: 300 }).pixelWidth, 300);
});

test("arbitrary and print-resolution DPI values calculate physical pixel dimensions dynamically", () => {
  assert.equal(calculateRasterDimensions({ width: 12, height: 18, unit: "in", dpi: 200 }).pixelWidth, 2400);
  assert.deepEqual(
    [300, 600, 900, 1200].map((dpi) => calculateRasterDimensions({ width: 12, height: 18, unit: "in", dpi, maxPixels: 320_000_000, maxDimension: 22_000 })),
    [
      { pixelWidth: 3600, pixelHeight: 5400, widthIn: 12, heightIn: 18, dpi: 300 },
      { pixelWidth: 7200, pixelHeight: 10800, widthIn: 12, heightIn: 18, dpi: 600 },
      { pixelWidth: 10800, pixelHeight: 16200, widthIn: 12, heightIn: 18, dpi: 900 },
      { pixelWidth: 14400, pixelHeight: 21600, widthIn: 12, heightIn: 18, dpi: 1200 },
    ],
  );
});

test("physical unit changes preserve dimensions", () => {
  assert.equal(convertPhysicalDimension(10, "in", "cm"), 25.4);
  assert.equal(convertPhysicalDimension(25.4, "mm", "in"), 1);
});

test("raster dimensions reject invalid values and unsafe output instead of downscaling", () => {
  assert.throws(() => calculateRasterDimensions({ width: 0, height: 10, unit: "in", dpi: 300 }), /positive/);
  for (const dpi of ["", 0, -72, "not a number"]) assert.throws(() => calculateRasterDimensions({ width: 1, height: 1, unit: "in", dpi }), /positive whole-number DPI/);
  assert.throws(() => calculateRasterDimensions({ width: 1, height: 1, unit: "in", dpi: 200.5 }), /whole-number DPI/);
  assert.throws(() => calculateRasterDimensions({ width: 50, height: 50, unit: "in", dpi: 300 }), /exceeds the safe/);
  assert.throws(() => calculateRasterDimensions({ width: 20, height: 1, unit: "in", dpi: 1000, maxDimension: 1000 }), /per-side limit/);
  assert.throws(() => calculateRasterDimensions({ width: 1, height: 1, unit: "in", dpi: 65_536, format: "jpg" }), /65,535 DPI or lower/);
  assert.equal(calculateRasterDimensions({ width: 0.01, height: 0.01, unit: "in", dpi: 65_536, format: "png" }).pixelWidth, 655);
  assert.equal(MAX_JPEG_DPI, 65_535);
  assert.equal(MAX_PNG_DPI, 109_092_169);
  assert.equal(calculateRasterDimensions({ width: 0.000001, height: 0.000001, unit: "in", dpi: MAX_PNG_DPI, format: "png" }).pixelWidth, 109);
  assert.throws(() => calculateRasterDimensions({ width: 0.000001, height: 0.000001, unit: "in", dpi: MAX_PNG_DPI + 1, format: "png" }), /PNG resolution must be 109,092,169 DPI or lower/);
});

test("raster safety guards accept their exact boundaries and reject the first oversized values", () => {
  const pixelBoundary = calculateRasterDimensions({ width: 20000, height: 10000, unit: "px", dpi: 96 });
  assert.equal(pixelBoundary.pixelWidth * pixelBoundary.pixelHeight, MAX_RASTER_EXPORT_PIXELS);
  const sideBoundary = calculateRasterDimensions({ width: MAX_RASTER_EXPORT_DIMENSION, height: 1, unit: "px", dpi: 96 });
  assert.equal(sideBoundary.pixelWidth, MAX_RASTER_EXPORT_DIMENSION);
  assert.throws(() => calculateRasterDimensions({ width: 50, height: 50, unit: "in", dpi: 300 }), /225,000,000 pixels/);
  assert.throws(() => calculateRasterDimensions({ width: MAX_RASTER_EXPORT_DIMENSION + 1, height: 1, unit: "px", dpi: 96 }), /32,768 px per-side limit/);
});

test("A4 and A3 requested dimensions at 300, 600 and 1000 DPI honor the exact safety limits", () => {
  const cases = [
    ["A4", 794, 1123, 300, 2481, 3509, 8_705_829, true],
    ["A4", 794, 1123, 600, 4963, 7019, 34_835_297, true],
    ["A4", 794, 1123, 1000, 8271, 11698, 96_754_158, true],
    ["A3", 1123, 1587, 300, 3509, 4959, 17_401_131, true],
    ["A3", 1123, 1587, 600, 7019, 9919, 69_621_461, true],
    ["A3", 1123, 1587, 1000, 11698, 16531, 193_379_638, true],
  ];
  for (const [name, widthCss, heightCss, dpi, pixelWidth, pixelHeight, pixels, allowed] of cases) {
    if (allowed) {
      const result = calculateRasterDimensions({ width: widthCss, height: heightCss, unit: "px", dpi });
      assert.equal(result.pixelWidth, pixelWidth, `${name} ${dpi} DPI width`);
      assert.equal(result.pixelHeight, pixelHeight, `${name} ${dpi} DPI height`);
      assert.equal(result.pixelWidth * result.pixelHeight, pixels);
    } else {
      assert.throws(() => calculateRasterDimensions({ width: widthCss, height: heightCss, unit: "px", dpi }), new RegExp(`${pixelWidth.toLocaleString("en-US")}.*${pixelHeight.toLocaleString("en-US")}`));
    }
  }
});

test("tile bleed covers scaled text and image effects without shrinking the requested minimum", () => {
  const bleed = calculateRasterTileBleed([
    { type: "text", shadowEnabled: true, shadowBlur: 20, shadowOffsetX: 3, shadowOffsetY: 4, glowEnabled: true, glowBlur: 12 },
    { type: "image", imageShadowEnabled: true, imageShadowBlur: 8, imageShadowOffsetX: 2, imageShadowOffsetY: 3, imageOutlineEnabled: true, imageOutlineWidth: 2, imageFilters: { blur: 5 } },
  ], 10, 10, 8);
  assert.equal(bleed, 470);
  assert.equal(calculateRasterTileBleed([], 1, 1, 12), 12);
});

test("PNG resolution metadata inserts a pHYs chunk after IHDR", () => {
  const png = Uint8Array.from([137,80,78,71,13,10,26,10, 0,0,0,13, 73,72,68,82, 0,0,0,1, 0,0,0,1, 8,6,0,0,0, 31,21,196,137, 0,0,0,0, 73,69,78,68, 174,66,96,130]);
  const output = addPngResolutionMetadata(png, 300);
  assert.equal(new TextDecoder().decode(output.subarray(37, 41)), "pHYs");
  const ppmX = new DataView(output.buffer, output.byteOffset + 41, 4).getUint32(0);
  assert.equal(ppmX, Math.round(300 / 0.0254));
  assert.equal(new TextDecoder().decode(output.subarray(8, 12)), "\u0000\u0000\u0000\r");
});

test("PNG sRGB metadata inserts a standard rendering-intent chunk and is idempotent", () => {
  const png = Uint8Array.from([137,80,78,71,13,10,26,10, 0,0,0,13, 73,72,68,82, 0,0,0,1, 0,0,0,1, 8,6,0,0,0, 31,21,196,137, 0,0,0,0, 73,69,78,68, 174,66,96,130]);
  const output = addPngSrgbMetadata(png);
  assert.equal(new TextDecoder().decode(output.subarray(37, 41)), "sRGB");
  assert.equal(output[41], 0);
  assert.equal(new TextDecoder().decode(addPngSrgbMetadata(output)), new TextDecoder().decode(output));
});

test("JPEG ICC profile metadata uses ordered APP2 chunks and preserves profile bytes", () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const profile = Uint8Array.from({ length: 70_000 }, (_, index) => index & 255);
  const output = addJpegIccProfile(jpeg, profile);
  const segments = [];
  let offset = 2;
  while (offset + 18 < output.length && output[offset] === 0xff && output[offset + 1] === 0xe2) {
    const length = (output[offset + 2] << 8) | output[offset + 3];
    assert.equal(new TextDecoder().decode(output.subarray(offset + 4, offset + 16)), "ICC_PROFILE\0");
    segments.push(output.subarray(offset + 18, offset + 2 + length));
    offset += length + 2;
  }
  assert.equal(segments.length, 2);
  assert.deepEqual(Buffer.concat(segments.map((segment) => Buffer.from(segment))), Buffer.from(profile));
});

test("JPEG resolution metadata sets JFIF units to DPI and records the selected density", () => {
  const jpeg = Uint8Array.from([0xff,0xd8,0xff,0xe0,0,16,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xff,0xd9]);
  const output = addJpegResolutionMetadata(jpeg, 600);
  assert.deepEqual(Array.from(output.subarray(13, 18)), [1, 2, 88, 2, 88]);
  assert.equal(output[0], 0xff);
  assert.equal(output[1], 0xd8);
});

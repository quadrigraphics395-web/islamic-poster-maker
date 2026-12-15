import test from "node:test";
import assert from "node:assert/strict";
import { presetTraceOptions, traceBitmap } from "./bitmapTrace.js";

function image(width, height, color = [255, 255, 255, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index += 1) data.set(color, index * 4);
  return { width, height, data };
}

function fillRect(source, x1, y1, x2, y2, color) {
  for (let y = y1; y < y2; y += 1) for (let x = x1; x < x2; x += 1) source.data.set(color, (y * source.width + x) * 4);
  return source;
}

const black = [0, 0, 0, 255];
const white = [255, 255, 255, 255];

test("outline trace removes border-connected background and keeps enclosed counters", () => {
  const source = fillRect(image(20, 20), 4, 4, 16, 16, black);
  fillRect(source, 8, 8, 12, 12, white);
  const result = traceBitmap(source, presetTraceOptions("outline", "Line Art", { colors: 2, minimumRegionSize: 1, noiseReduction: 0 }));
  assert.equal(result.method, "outline");
  assert.ok(result.regions.length >= 1);
  const blackRegion = result.regions.find((region) => region.color.toLowerCase() === "#000000");
  assert.ok(blackRegion);
  assert.ok(blackRegion.paths.some((path) => path.closed));
  assert.ok(blackRegion.paths.length >= 2, "the black region should include its outer contour and enclosed counter");
  assert.equal(result.stats.colorCount, result.regions.length);
});

test("outline trace quantizes color and removes selected palette entries", () => {
  const source = fillRect(image(20, 12), 1, 1, 10, 11, [220, 30, 40, 255]);
  fillRect(source, 10, 1, 19, 11, [30, 80, 220, 255]);
  const result = traceBitmap(source, { method: "outline", removeBackground: true, colors: 4, minimumRegionSize: 1, noiseReduction: 0 });
  assert.equal(result.stats.colorCount, 2);
  const red = result.regions.find((region) => region.color.toLowerCase().includes(""));
  const removeRed = traceBitmap(source, { method: "outline", removeBackground: true, colors: 4, minimumRegionSize: 1, noiseReduction: 0, removeColors: [red.color] });
  assert.equal(removeRed.regions.length, 1);
  assert.throws(() => traceBitmap(source, { method: "outline", removeBackground: true, colors: 4, removeColors: result.regions.map((region) => region.color) }), /Every traced color/);
});

test("centerline trace returns open editable paths near a thick stroke's midline", () => {
  const source = fillRect(image(32, 20), 5, 8, 27, 12, black);
  const result = traceBitmap(source, { method: "centerline", removeBackground: true, threshold: 160, foreground: "dark", minimumRegionSize: 1, noiseReduction: 0, pathSimplification: 0, smoothing: 0 });
  assert.equal(result.method, "centerline");
  assert.ok(result.regions[0].paths.length > 0);
  assert.ok(result.regions[0].paths.some((path) => !path.closed));
  assert.ok(result.stats.averageStrokeWidth >= 3);
  const allY = result.regions[0].paths.flatMap((path) => path.nodes.map((node) => node.y));
  assert.ok(allY.every((y) => y >= 9 && y <= 11));
});

test("color outline removes a sampled black background and keeps a white artwork region", () => {
  const source = fillRect(image(24, 18, black), 7, 4, 17, 14, white);
  const result = traceBitmap(source, { method: "outline", colorMode: "color", colors: 4, removeBackground: true, backgroundColor: "#000000", backgroundTolerance: 8, minimumRegionSize: 1, noiseReduction: 0 });
  assert.equal(result.regions.length, 1);
  assert.equal(result.regions[0].color.toLowerCase(), "#ffffff");
});

test("transparent PNG pixels stay transparent and do not become a rectangular background path", () => {
  const source = image(18, 14, [0, 0, 0, 0]);
  fillRect(source, 5, 3, 13, 11, [32, 150, 72, 255]);
  const result = traceBitmap(source, { method: "outline", colorMode: "color", colors: 6, removeBackground: true, backgroundColor: "#ffffff", minimumRegionSize: 1, noiseReduction: 0 });
  assert.equal(result.regions.length, 1);
  assert.equal(result.regions[0].color.toLowerCase(), "#209648");
});

test("near-white sampled backgrounds are removed without removing enclosed white artwork", () => {
  const source = fillRect(image(24, 20, [247, 247, 247, 255]), 5, 4, 19, 16, black);
  fillRect(source, 10, 8, 14, 12, [247, 247, 247, 255]);
  const result = traceBitmap(source, { method: "outline", colorMode: "color", colors: 4, removeBackground: true, backgroundColor: "#f7f7f7", backgroundTolerance: 12, minimumRegionSize: 1, noiseReduction: 0 });
  const darkRegion = result.regions.find((region) => region.color.toLowerCase() === "#000000");
  assert.ok(darkRegion);
  assert.equal(darkRegion.paths.length, 2);
});

test("maximum colors reduces a palette and merge tolerance combines similar colors", () => {
  const paletteSource = image(30, 12, [0, 0, 0, 0]);
  fillRect(paletteSource, 1, 1, 10, 11, [220, 30, 40, 255]);
  fillRect(paletteSource, 10, 1, 19, 11, [30, 190, 70, 255]);
  fillRect(paletteSource, 19, 1, 29, 11, [30, 80, 220, 255]);
  const reduced = traceBitmap(paletteSource, { method: "outline", colors: 2, removeBackground: false, mergeSimilarColors: false, minimumRegionSize: 1, noiseReduction: 0 });
  assert.ok(reduced.stats.colorCount <= 2);

  const source = image(20, 12, [255, 255, 255, 0]);
  fillRect(source, 1, 1, 10, 11, [220, 30, 40, 255]);
  fillRect(source, 10, 1, 19, 11, [224, 34, 42, 255]);
  const separate = traceBitmap(source, { method: "outline", colors: 8, removeBackground: false, mergeSimilarColors: false, minimumRegionSize: 1, noiseReduction: 0 });
  assert.equal(separate.stats.colorCount, 2);
  const merged = traceBitmap(source, { method: "outline", colors: 1, removeBackground: false, mergeSimilarColors: true, mergeTolerance: 100, minimumRegionSize: 1, noiseReduction: 0 });
  assert.equal(merged.stats.colorCount, 1);
});

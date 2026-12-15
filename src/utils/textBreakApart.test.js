import test from "node:test";
import assert from "node:assert/strict";
import { charCenterOffsets, getRasterInkBounds, graphemeClusters, isRtlScriptText, lineHeightPx, splitTextLines } from "./textBreakApart.js";

test("detects Arabic/Urdu script for RTL-safe handling", () => {
  assert.equal(isRtlScriptText("خوبصورت اردو"), true);
  assert.equal(isRtlScriptText("بسم الله"), true);
  assert.equal(isRtlScriptText("Hello world"), false);
  assert.equal(isRtlScriptText(""), false);
});

test("grapheme clusters keep combining marks and emoji sequences together", () => {
  assert.deepEqual(graphemeClusters("aé😀b"), ["a", "é", "😀", "b"]);
  assert.deepEqual(graphemeClusters(""), []);
});

test("splitTextLines splits on newlines preserving indexes", () => {
  assert.deepEqual(splitTextLines("ONE\nTWO\nTHREE"), ["ONE", "TWO", "THREE"]);
  assert.deepEqual(splitTextLines("ONE"), ["ONE"]);
});

test("charCenterOffsets centers characters relative to the text box center", () => {
  assert.deepEqual(charCenterOffsets([10, 20, 10], "left", 40), [-15, 0, 15]);
  assert.deepEqual(charCenterOffsets([10, 10], "center", 40), [-5, 5]);
  assert.deepEqual(charCenterOffsets([10, 10], "right", 40), [5, 15]);
  assert.deepEqual(charCenterOffsets([], "center", 40), []);
});

test("lineHeightPx uses fontSize and lineHeight defaults", () => {
  assert.equal(lineHeightPx({ fontSize: 20, lineHeight: 1.5 }), 30);
  assert.equal(lineHeightPx({ fontSize: 16 }), 20);
});

test("raster ink bounds include isolated dots and upper/lower marks", () => {
  const width = 7;
  const height = 8;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = 255;
    data[index * 4 + 1] = 255;
    data[index * 4 + 2] = 255;
    data[index * 4 + 3] = 255;
  }
  for (const [x, y] of [[3, 1], [1, 3], [5, 6]]) data[(y * width + x) * 4] = 0;
  assert.deepEqual(getRasterInkBounds({ width, height, data }), { left: 1, top: 1, right: 5, bottom: 6, width: 5, height: 6 });
  assert.equal(getRasterInkBounds({ width, height, data: new Uint8ClampedArray(width * height * 4) }), null);
});

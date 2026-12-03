import test from "node:test";
import assert from "node:assert/strict";
import { getWorkspaceExportDimensions } from "./workspaceExport.js";

test("workspace export centers the full workspace around the original page dimensions", () => {
  const result = getWorkspaceExportDimensions(800, 1200, 5, 100_000_000);
  assert.deepEqual(result, {
    width: 4000,
    height: 6000,
    pageWidth: 800,
    pageHeight: 1200,
    pageOffsetX: 1600,
    pageOffsetY: 2400,
    scale: 1,
  });
});

test("workspace export applies safe pixel and side limits without losing the centered page", () => {
  const result = getWorkspaceExportDimensions(2481, 3509);
  assert.ok(result.width * result.height <= 18_000_000);
  assert.ok(result.width <= 16_384);
  assert.ok(result.height <= 16_384);
  assert.equal(result.width, result.pageWidth * 5);
  assert.equal(result.height, result.pageHeight * 5);
  assert.equal(result.pageOffsetX, result.pageWidth * 2);
  assert.equal(result.pageOffsetY, result.pageHeight * 2);
  assert.ok(result.scale < 1);
});

test("workspace export rejects invalid inputs and impossible safety limits", () => {
  assert.throws(() => getWorkspaceExportDimensions(0, 1200), /supported image limits/i);
  assert.throws(() => getWorkspaceExportDimensions(800, 1200, 5, 24, 100), /supported image limits/i);
  assert.throws(() => getWorkspaceExportDimensions(Number.MAX_VALUE, Number.MAX_VALUE), /supported image limits/i);
});

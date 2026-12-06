import test from "node:test";
import assert from "node:assert/strict";
import { clampCanvasPan, clampCanvasPanWithMargins, clampCanvasZoom, fitBoundsInViewport, fitCanvasToViewport, fitWorkspacePageToViewport, fitWorkspaceZoom, MAX_CANVAS_ZOOM, MIN_CANVAS_ZOOM, mobilePropertiesWidth, workspaceDimensions, zoomOffsetAtPoint, WORKSPACE_EXTENT } from "./canvasViewport.js";

test("MAX_CANVAS_ZOOM is exactly 20x document scale (2000%)", () => {
  assert.strictEqual(MAX_CANVAS_ZOOM, 20);
});

test("MIN_CANVAS_ZOOM is 0.01 (1%)", () => {
  assert.strictEqual(MIN_CANVAS_ZOOM, 0.01);
});

test("clampCanvasZoom caps at MAX_CANVAS_ZOOM (20 = 2000%)", () => {
  assert.strictEqual(clampCanvasZoom(100), 20);
  assert.strictEqual(clampCanvasZoom(50), 20);
  assert.strictEqual(clampCanvasZoom(20), 20);
});

test("zoom multiplier cap accounts for the initial fit scale", () => {
  const fitScale = 0.1995;
  const maximumMultiplier = clampCanvasZoom(500, fitScale);
  assert.ok(Math.abs(maximumMultiplier * fitScale * 100 - 2000) < 1e-9);
  assert.equal(clampCanvasZoom(maximumMultiplier * 1.2, fitScale), maximumMultiplier);
  assert.ok(Math.round(clampCanvasZoom(maximumMultiplier, fitScale) * fitScale * 100) === 2000);
  assert.equal(clampCanvasZoom(maximumMultiplier / 1.2, fitScale) < maximumMultiplier, true);
});

test("clampCanvasZoom floors at MIN_CANVAS_ZOOM (0.01 = 1%)", () => {
  assert.strictEqual(clampCanvasZoom(0), 0.01);
  assert.strictEqual(clampCanvasZoom(0.001), 0.01);
  assert.strictEqual(clampCanvasZoom(0.01), 0.01);
});

test("clampCanvasZoom returns 1 for non-finite values", () => {
  assert.strictEqual(clampCanvasZoom(NaN), 1);
});

test("clampCanvasZoom passes through valid values unchanged", () => {
  assert.strictEqual(clampCanvasZoom(1), 1);
  assert.strictEqual(clampCanvasZoom(1.5), 1.5);
  assert.strictEqual(clampCanvasZoom(10), 10);
});

test("A4 portrait keeps its physical aspect ratio when fitted to a narrow mobile workspace", () => {
  const fitted = fitCanvasToViewport(794, 1123, 220, 320);
  assert.ok(Math.abs(fitted.width / fitted.height - 794 / 1123) < 1e-12);
  assert.ok(fitted.width <= 220);
  assert.ok(fitted.height <= 320);
});

test("A4 landscape keeps its aspect ratio and fits both workspace dimensions", () => {
  const fitted = fitCanvasToViewport(1123, 794, 300, 180);
  assert.ok(Math.abs(fitted.width / fitted.height - 1123 / 794) < 1e-12);
  assert.ok(fitted.width <= 300);
  assert.ok(fitted.height <= 180);
});

test("custom pixel, inch, and feet document dimensions use the same uniform fit", () => {
  const pixels = fitCanvasToViewport(1600, 900, 320, 400);
  const inches = fitCanvasToViewport(8.5 * 96, 11 * 96, 320, 400);
  const feet = fitCanvasToViewport(2 * 12 * 96, 3 * 12 * 96, 320, 400);
  for (const fitted of [pixels, inches, feet]) {
    assert.ok(fitted.width <= 320);
    assert.ok(fitted.height <= 400);
  }
  assert.ok(Math.abs(pixels.width / pixels.height - 16 / 9) < 1e-12);
  assert.ok(Math.abs(inches.width / inches.height - 8.5 / 11) < 1e-12);
  assert.ok(Math.abs(feet.width / feet.height - 2 / 3) < 1e-12);
});

test("zoom scales width and height uniformly without changing document ratio", () => {
  const fit = fitCanvasToViewport(794, 1123, 220, 320);
  const zoomed = fitCanvasToViewport(794, 1123, 220, 320, 1.7);
  assert.ok(Math.abs(zoomed.width / zoomed.height - 794 / 1123) < 1e-12);
  assert.ok(Math.abs(zoomed.width / fit.width - 1.7) < 1e-12);
  assert.ok(Math.abs(zoomed.height / fit.height - 1.7) < 1e-12);
});

test("mobile properties column stays near one quarter of 360, 390, and 430 pixel viewports", () => {
  assert.ok(Math.abs(mobilePropertiesWidth(360) - 86.4) < 1e-9);
  assert.ok(Math.abs(mobilePropertiesWidth(390) - 93.6) < 1e-9);
  assert.ok(Math.abs(mobilePropertiesWidth(430) - 103.2) < 1e-9);
  assert.equal(mobilePropertiesWidth(240), 80);
  assert.equal(mobilePropertiesWidth(600), 108);
});

test("invalid or zero viewport values return an empty fit", () => {
  assert.deepEqual(fitCanvasToViewport(794, 1123, 0, 300), { width: 0, height: 0, scale: 0 });
  assert.deepEqual(fitCanvasToViewport(794, 1123, 200, 300, 0), { width: 0, height: 0, scale: 0 });
});

test("panning clamps a zoomed page to the viewport edges so it cannot disappear", () => {
  assert.deepEqual(clampCanvasPan({ x: 900, y: -900 }, 800, 1000, 500, 600, 2), { x: 550, y: -700 });
  assert.deepEqual(clampCanvasPan({ x: -80, y: 90 }, 400, 500, 500, 600, 1), { x: 0, y: 0 });
});

test("panning remains available only on the axes that overflow the workspace", () => {
  assert.deepEqual(clampCanvasPan({ x: 900, y: 300 }, 800, 300, 500, 600, 2), { x: 550, y: 0 });
});

test("invalid pan geometry falls back to a centered canvas", () => {
  assert.deepEqual(clampCanvasPan({ x: 30, y: -15 }, 800, 1000, 500, 600, 0), { x: 0, y: 0 });
  assert.deepEqual(clampCanvasPan({ x: Infinity, y: NaN }, 800, 1000, 500, 600, 2), { x: 0, y: 0 });
});

test("zoom offset keeps the document point under the pointer fixed", () => {
  const before = { x: -80, y: 30 };
  const next = zoomOffsetAtPoint(before, 1, 1.5, 180, 220, 500, 400, 800, 700);
  const docX = (180 - 250 - before.x) / 1;
  const docY = (220 - 200 - before.y) / 1;
  assert.ok(Math.abs((250 + next.x + docX * 1.5) - 180) < 1e-9);
  assert.ok(Math.abs((200 + next.y + docY * 1.5) - 220) < 1e-9);
});

test("zoom offset respects pan bounds when the requested anchor cannot be retained", () => {
  assert.deepEqual(zoomOffsetAtPoint({ x: 0, y: 0 }, 1, 3, 0, 0, 500, 400, 200, 200), { x: 50, y: 100 });
});

test("pointer and pinch zoom preserve an off-center focal point while keeping part of the page visible", () => {
  const pointer = { x: 383, y: 400 };
  const before = { x: 0, y: 0 };
  const next = zoomOffsetAtPoint(before, 1, 1.4, pointer.x, pointer.y, 1012, 800, 766, 800, true);
  const documentPoint = {
    x: (pointer.x - 1012 / 2 - before.x),
    y: (pointer.y - 800 / 2 - before.y),
  };
  assert.ok(Math.abs(1012 / 2 + next.x + documentPoint.x * 1.4 - pointer.x) < 1e-9);
  assert.ok(Math.abs(800 / 2 + next.y + documentPoint.y * 1.4 - pointer.y) < 1e-9);
  const clamped = clampCanvasPanWithMargins({ x: 10000, y: -10000 }, 766, 800, 1012, 800, 1.4);
  assert.ok(Math.abs(clamped.x) < (766 * 1.4 + 1012) / 2);
  assert.ok(Math.abs(clamped.y) < (800 * 1.4 + 800) / 2);
});

test("zoom supports a practical 1% to 2000% document-scale range", () => {
  assert.equal(clampCanvasZoom(0), MIN_CANVAS_ZOOM);
  assert.equal(clampCanvasZoom(1000), MAX_CANVAS_ZOOM);
  assert.equal(clampCanvasZoom(64), MAX_CANVAS_ZOOM);
  assert.equal(MAX_CANVAS_ZOOM * 100, 2000);
});

test("Fit Selection respects the 2000% document scale ceiling", () => {
  const fitScale = 0.2;
  const fit = fitBoundsInViewport({ x: 0, y: 0, width: 1, height: 1 }, 200, 200, 500, 500, 1000, 1000, fitScale);
  assert.ok(Math.abs(fit.zoom * fitScale * 100 - 2000) < 1e-9);
});

test("Fit Selection centers the selected bounds and limits extreme zoom", () => {
  const fit = fitBoundsInViewport({ x: 180, y: 140, width: 40, height: 20 }, 800, 600, 500, 400);
  assert.equal(fit.zoom, 10.25);
  assert.deepEqual(fit.offset, { x: 2050, y: 1537.5 });
  const tiny = fitBoundsInViewport({ x: 100, y: 120, width: 0.01, height: 0.01 }, 800, 600, 500, 400);
  assert.equal(tiny.zoom, MAX_CANVAS_ZOOM);
  assert.ok(Math.abs(tiny.offset.x) <= (800 * MAX_CANVAS_ZOOM - 500) / 2);
});

test("the fitted page leaves a pasteboard margin while preserving A4 proportions", () => {
  const fitted = fitWorkspacePageToViewport(794, 1123, 1000, 700);
  assert.ok(Math.abs(fitted.width / fitted.height - 794 / 1123) < 1e-12);
  assert.ok(fitted.width <= 1000 * 0.72);
  assert.ok(fitted.height <= 700 * 0.72);
  assert.deepEqual(workspaceDimensions(fitted.width, fitted.height), {
    width: fitted.width * WORKSPACE_EXTENT,
    height: fitted.height * WORKSPACE_EXTENT,
  });
});

test("Fit Workspace scales the full five-page workspace inside desktop and mobile viewports", () => {
  for (const [viewWidth, viewHeight] of [[1440, 900], [390, 844]]) {
    const page = fitWorkspacePageToViewport(794, 1123, viewWidth, viewHeight);
    const zoom = fitWorkspaceZoom(794, 1123, viewWidth, viewHeight);
    const workspace = workspaceDimensions(page.width, page.height);
    assert.ok(workspace.width * zoom <= viewWidth * 0.9 + 1e-9);
    assert.ok(workspace.height * zoom <= viewHeight * 0.9 + 1e-9);
    assert.ok(zoom > 0 && zoom < 1);
  }
  assert.equal(fitWorkspaceZoom(794, 1123, 0, 844), 0);
});

test("selection fitting uses the page origin and permits panning across the full workspace", () => {
  const fit = fitBoundsInViewport(
    { x: 900, y: -120, width: 80, height: 60 },
    800, 1000, 500, 400, 4000, 5000,
  );
  assert.equal(fit.zoom, 5.125);
  assert.deepEqual(fit.offset, { x: -2767.5, y: 3023.75 });

  const pageOnly = clampCanvasPan({ x: 300, y: -300 }, 800, 1000, 500, 400, 1);
  const workspace = clampCanvasPan({ x: 300, y: -300 }, 4000, 5000, 500, 400, 1);
  assert.deepEqual(pageOnly, { x: 150, y: -300 });
  assert.deepEqual(workspace, { x: 300, y: -300 });
});

test("anchored zoom retains a pasteboard point using workspace pan bounds", () => {
  const offset = zoomOffsetAtPoint(
    { x: 0, y: 0 }, 1, 2, 400, 300, 800, 600, 800, 1000, true, 4000, 5000,
  );
  assert.deepEqual(offset, { x: 0, y: 0 });
});

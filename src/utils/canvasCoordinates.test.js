import assert from "node:assert/strict";
import test from "node:test";
import { canvasPointToClient, clientPointToCanvas, clientPointToPagePercent, pagePercentToWorkspacePoint, workspacePointToPagePercent } from "./canvasCoordinates.js";

test("pointer conversion returns canvas layout coordinates at normal and expanded zoom", () => {
  const rect = { left: 180, top: 90 };
  for (const zoom of [0.5, 1, 3, 6.4, 20]) {
    const screen = { x: rect.left + 244 * zoom, y: rect.top + 137 * zoom };
    assert.deepEqual(clientPointToCanvas(screen.x, screen.y, rect, zoom), { x: 244, y: 137 });
    assert.deepEqual(canvasPointToClient(244, 137, rect, zoom), screen);
  }
});

test("coordinate conversion handles canvas pan and rejects invalid scales", () => {
  const rect = { left: -73, top: 214 };
  assert.deepEqual(clientPointToCanvas(167, 514, rect, 2), { x: 120, y: 150 });
  assert.deepEqual(canvasPointToClient(120, 150, rect, 2), { x: 167, y: 514 });
  assert.equal(clientPointToCanvas(0, 0, rect, 0), null);
  assert.equal(canvasPointToClient(0, 0, rect, Number.NaN), null);
});

test("workspace points convert to and from page-relative coordinates without clipping off-page values", () => {
  const page = { width: 800, height: 1000 };
  const workspacePoint = pagePercentToWorkspacePoint(125, -20, page.width, page.height);
  assert.deepEqual(workspacePoint, { x: 2600, y: 1800 });
  const pagePercent = workspacePointToPagePercent(workspacePoint.x, workspacePoint.y, page.width, page.height);
  assert.equal(pagePercent.x, 125);
  assert.ok(Math.abs(pagePercent.y + 20) < 1e-10);
  assert.deepEqual(workspacePointToPagePercent(0, 0, page.width, page.height), { x: -200, y: -200 });
  assert.deepEqual(clientPointToPagePercent(140, 70, { left: 100, top: 100, width: 400, height: 500 }), { x: 10, y: -6 });
});

test("workspace coordinate conversion rejects invalid dimensions", () => {
  assert.equal(pagePercentToWorkspacePoint(50, 50, 0, 100), null);
  assert.equal(workspacePointToPagePercent(1, 1, 100, 100, 0), null);
  assert.equal(clientPointToPagePercent(1, 1, { left: 0, top: 0, width: 0, height: 100 }), null);
});

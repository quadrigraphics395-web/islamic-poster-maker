import assert from "node:assert/strict";
import test from "node:test";
import { clampGuidelinePosition, createWorkspaceRulerTicks, normalizeGuidelines } from "./workspaceRuler.js";

test("workspace ruler ticks include signed page-relative coordinates at the current view scale", () => {
  const ticks = createWorkspaceRulerTicks(200, 800, 1, "mm", 8);
  const zero = ticks.find((tick) => tick.value === 0);

  assert.ok(ticks.some((tick) => tick.value < 0));
  assert.ok(ticks.some((tick) => tick.value > 0));
  assert.equal(zero?.label, "0");
  assert.equal(zero?.position, 200);
  assert.ok(ticks.every((tick) => tick.position >= 0 && tick.position <= 800));
});

test("workspace ruler positions and intervals respond to zoom and pan", () => {
  const atDefaultZoom = createWorkspaceRulerTicks(200, 800, 1, "mm", 8);
  const zoomedAndPanned = createWorkspaceRulerTicks(80, 800, 2, "mm", 8);
  const defaultZero = atDefaultZoom.find((tick) => tick.value === 0);
  const zoomedZero = zoomedAndPanned.find((tick) => tick.value === 0);
  const defaultStep = atDefaultZoom[1].value - atDefaultZoom[0].value;
  const zoomedStep = zoomedAndPanned[1].value - zoomedAndPanned[0].value;

  assert.equal(defaultZero?.position, 200);
  assert.equal(zoomedZero?.position, 80);
  assert.ok(zoomedStep < defaultStep);
});

test("workspace ruler rejects invalid viewport and measurement inputs", () => {
  assert.deepEqual(createWorkspaceRulerTicks(0, 0, 1, "mm"), []);
  assert.deepEqual(createWorkspaceRulerTicks(0, 100, 0, "mm"), []);
  assert.deepEqual(createWorkspaceRulerTicks(0, 100, 1, "unknown"), []);
});

test("guidelines normalize malformed records and preserve valid document coordinates", () => {
  assert.deepEqual(normalizeGuidelines([
    { id: "h-1", axis: "horizontal", position: -120 },
    { id: "v-1", axis: "vertical", position: 794 },
    { id: "bad-axis", axis: "diagonal", position: 5 },
    { id: "bad-position", axis: "horizontal", position: Number.NaN },
    { id: "h-1", axis: "vertical", position: 20 },
    null,
  ]), [
    { id: "h-1", axis: "horizontal", position: -120 },
    { id: "v-1", axis: "vertical", position: 794 },
  ]);
  assert.deepEqual(normalizeGuidelines(undefined), []);
});

test("guideline placement stays within the five-page workspace", () => {
  assert.equal(clampGuidelinePosition(-3000, 1000), -2000);
  assert.equal(clampGuidelinePosition(4000, 1000), 3000);
  assert.equal(clampGuidelinePosition(750, 1000), 750);
  assert.equal(clampGuidelinePosition(20, 0), null);
});

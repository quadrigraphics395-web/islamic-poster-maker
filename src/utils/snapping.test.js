import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PAGE_CENTER_AABB,
  alignmentDeltaFor,
  buildSnapTargets,
  findSnapAdjustment,
  getObjectAabb,
  getObjectSnapPoints,
  unionAabb,
} from "./snapping.js";

const W = 800;
const H = 1000;

describe("getObjectAabb", () => {
  it("returns the unrotated box for a centered object", () => {
    const box = getObjectAabb({ x: 50, y: 50, width: 40, height: 20 }, W, H);
    assert.equal(box.left, 30);
    assert.equal(box.right, 70);
    assert.equal(box.top, 40);
    assert.equal(box.bottom, 60);
    assert.equal(box.centerX, 50);
    assert.equal(box.centerY, 50);
  });

  it("expands the box when rotated 90 degrees", () => {
    const box = getObjectAabb({ x: 50, y: 50, width: 40, height: 20, rotation: 90 }, W, H);
    // 40% of 800px = 320px wide, 20% of 1000px = 200px tall; rotated swaps extents in px space.
    assert.ok(Math.abs(box.width - (200 / W * 100)) < 1e-9);
    assert.ok(Math.abs(box.height - (320 / H * 100)) < 1e-9);
    assert.ok(Math.abs(box.centerX - 50) < 1e-9);
    assert.ok(Math.abs(box.centerY - 50) < 1e-9);
  });

  it("returns null for missing page size", () => {
    assert.equal(getObjectAabb({ x: 1, y: 1, width: 1, height: 1 }, 0, H), null);
  });
});

describe("getObjectSnapPoints", () => {
  it("provides corners, edge midpoints, and center", () => {
    const points = getObjectSnapPoints({ x: 50, y: 50, width: 40, height: 20 }, W, H);
    assert.equal(points.length, 9);
    assert.ok(points.some((p) => p.kind === "center" && p.x === 50 && p.y === 50));
    assert.ok(points.some((p) => p.kind === "corner" && p.x === 30 && p.y === 40));
    assert.ok(points.some((p) => p.kind === "edge-midpoint" && p.x === 50 && p.y === 40));
  });
});

describe("buildSnapTargets", () => {
  it("keeps guidelines positioned outside the page as pasteboard targets", () => {
    const targets = buildSnapTargets({
      guidelines: [
        { id: "left", axis: "vertical", positionPct: -18 },
        { id: "below", axis: "horizontal", positionPct: 125 },
      ],
      pageWidthPx: W,
      pageHeightPx: H,
      modes: { guidelines: true },
    });
    assert.ok(targets.vLines.some((line) => line.pos === -18 && line.kind === "guideline"));
    assert.ok(targets.hLines.some((line) => line.pos === 125 && line.kind === "guideline"));
  });

  it("includes page and pasteboard guidelines and page references, excludes moving objects", () => {
    const targets = buildSnapTargets({
      objects: [
        { id: "a", x: 20, y: 20, width: 10, height: 10 },
        { id: "b", x: 80, y: 80, width: 10, height: 10 },
      ],
      guidelines: [
        { id: "g1", axis: "vertical", positionPct: 25 },
        { id: "g2", axis: "horizontal", positionPct: 130 },
      ],
      pageWidthPx: W,
      pageHeightPx: H,
      modes: { guidelines: true, objects: true, page: true },
      excludeIds: new Set(["a"]),
    });
    assert.ok(targets.vLines.some((line) => line.kind === "guideline" && line.pos === 25));
    assert.ok(targets.hLines.some((line) => line.kind === "guideline" && line.pos === 130));
    assert.ok(targets.vLines.some((line) => line.kind === "page" && line.pos === 50));
    assert.ok(targets.points.every((point) => point.id !== "a"));
    assert.ok(targets.points.some((point) => point.id === "b"));
  });
});

describe("findSnapAdjustment", () => {
  const targets = buildSnapTargets({
    objects: [{ id: "b", x: 80, y: 80, width: 20, height: 20 }],
    guidelines: [{ id: "g1", axis: "vertical", positionPct: 25 }],
    pageWidthPx: W,
    pageHeightPx: H,
    modes: { guidelines: true, objects: true, page: true },
  });

  it("snaps a candidate to a vertical guideline within radius", () => {
    const result = findSnapAdjustment([{ x: 26, y: 10 }], targets, 3, 3);
    assert.equal(result.dx, -1);
    assert.equal(result.xSnap.pointIndex, 0);
    assert.equal(result.label, "Snap to Guideline");
    assert.ok(result.lines.some((line) => line.axis === "v" && line.pos === 25 && line.kind === "guideline"));
    assert.ok(result.markers.some((marker) => marker.x === 25));
  });

  it("does not snap outside the radius", () => {
    const result = findSnapAdjustment([{ x: 40, y: 10 }], targets, 3, 3);
    assert.equal(result.xSnap, null);
    assert.equal(result.label, null);
  });

  it("prefers the guideline over a nearer-priority page line at equal distance", () => {
    const result = findSnapAdjustment([{ x: 37.5, y: 10 }], {
      vLines: [
        { pos: 25, kind: "guideline", label: "Snap to Guideline" },
        { pos: 50, kind: "page", label: "Snap to Page" },
      ],
      hLines: [],
      points: [],
    }, 20, 20);
    assert.equal(result.xSnap.kind, "guideline");
  });

  it("snaps to grid at lowest priority when no other target applies", () => {
    const result = findSnapAdjustment([{ x: 40.6, y: 10 }], { vLines: [], hLines: [], points: [] }, 3, 3, 2);
    assert.ok(Math.abs(result.dx + 0.6) < 1e-9);
    assert.equal(result.xSnap.kind, "grid");
    assert.equal(result.label, "Snap to Grid");
  });

  it("snaps candidate points to object points on both axes", () => {
    const result = findSnapAdjustment([{ x: 71, y: 69 }], targets, 3, 3);
    assert.equal(result.dx, -1);
    assert.equal(result.dy, 1);
    assert.equal(result.ySnap.kind, "object");
  });
});

describe("alignmentDeltaFor", () => {
  const ref = { left: 20, top: 30, right: 60, bottom: 70, centerX: 40, centerY: 50, width: 40, height: 40 };
  const box = { left: 5, top: 5, right: 15, bottom: 25, centerX: 10, centerY: 15, width: 10, height: 20 };
  it("aligns each edge and center", () => {
    assert.deepEqual(alignmentDeltaFor("left", box, ref), { dx: 15, dy: 0 });
    assert.deepEqual(alignmentDeltaFor("right", box, ref), { dx: 45, dy: 0 });
    assert.deepEqual(alignmentDeltaFor("top", box, ref), { dx: 0, dy: 25 });
    assert.deepEqual(alignmentDeltaFor("bottom", box, ref), { dx: 0, dy: 45 });
    assert.deepEqual(alignmentDeltaFor("vcenter", box, ref), { dx: 30, dy: 0 });
    assert.deepEqual(alignmentDeltaFor("hcenter", box, ref), { dx: 0, dy: 35 });
  });
  it("centers on the page with PAGE_CENTER_AABB", () => {
    assert.deepEqual(alignmentDeltaFor("vcenter", box, PAGE_CENTER_AABB), { dx: 40, dy: 0 });
    assert.deepEqual(alignmentDeltaFor("hcenter", box, PAGE_CENTER_AABB), { dx: 0, dy: 35 });
  });
});

describe("unionAabb", () => {
  it("unions boxes", () => {
    const union = unionAabb([
      { left: 10, top: 10, right: 20, bottom: 20 },
      { left: 30, top: 5, right: 40, bottom: 25 },
    ]);
    assert.equal(union.left, 10);
    assert.equal(union.top, 5);
    assert.equal(union.right, 40);
    assert.equal(union.bottom, 25);
    assert.equal(union.centerX, 25);
    assert.equal(unionAabb([]), null);
  });
});

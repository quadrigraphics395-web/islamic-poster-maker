// Snapping and alignment geometry helpers.
//
// Coordinate model (matches the editor's object model):
// - Object x/y are the object CENTER in page-percent coordinates
//   (100 = full page width / height).
// - Object width/height are in page-percent of page width / height.
// - rotation is in degrees around the object pivot (pivotX/pivotY in
//   percent of the object's own box, defaulting to 50/50 = center).
// - Guideline positions are in document pixels (see workspaceRuler.js);
//   callers convert them to page-percent before building targets.
//
// All functions are pure and operate in page-percent space unless noted.

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function getObjectAabb(object, pageWidthPx, pageHeightPx) {
  if (!object) return null;
  const pageW = finite(pageWidthPx);
  const pageH = finite(pageHeightPx);
  if (pageW <= 0 || pageH <= 0) return null;
  const centerXPct = finite(object.x);
  const centerYPct = finite(object.y);
  const widthPct = Math.max(0, finite(object.width));
  const heightPct = Math.max(0, finite(object.height));
  const pivotXPct = finite(object.pivotX, 50);
  const pivotYPct = finite(object.pivotY, 50);
  const rotation = finite(object.rotation);

  // Work in pixel space so rotation uses a uniform scale.
  const centerX = centerXPct / 100 * pageW;
  const centerY = centerYPct / 100 * pageH;
  const halfW = widthPct / 100 * pageW / 2;
  const halfH = heightPct / 100 * pageH / 2;
  const pivotX = centerX + (pivotXPct - 50) / 100 * widthPct / 100 * pageW;
  const pivotY = centerY + (pivotYPct - 50) / 100 * heightPct / 100 * pageH;

  let corners = [
    [centerX - halfW, centerY - halfH],
    [centerX + halfW, centerY - halfH],
    [centerX + halfW, centerY + halfH],
    [centerX - halfW, centerY + halfH],
  ];
  if (rotation) {
    const radians = rotation * Math.PI / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    corners = corners.map(([x, y]) => {
      const dx = x - pivotX;
      const dy = y - pivotY;
      return [pivotX + dx * cos - dy * sin, pivotY + dx * sin + dy * cos];
    });
  }
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const leftPx = Math.min(...xs);
  const rightPx = Math.max(...xs);
  const topPx = Math.min(...ys);
  const bottomPx = Math.max(...ys);
  const left = leftPx / pageW * 100;
  const right = rightPx / pageW * 100;
  const top = topPx / pageH * 100;
  const bottom = bottomPx / pageH * 100;
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    centerX: (left + right) / 2,
    centerY: (top + bottom) / 2,
  };
}

export function getObjectSnapPoints(object, pageWidthPx, pageHeightPx) {
  const box = getObjectAabb(object, pageWidthPx, pageHeightPx);
  if (!box) return [];
  const { left, top, right, bottom, centerX, centerY } = box;
  return [
    { x: left, y: top, kind: "corner" },
    { x: right, y: top, kind: "corner" },
    { x: right, y: bottom, kind: "corner" },
    { x: left, y: bottom, kind: "corner" },
    { x: centerX, y: top, kind: "edge-midpoint" },
    { x: right, y: centerY, kind: "edge-midpoint" },
    { x: centerX, y: bottom, kind: "edge-midpoint" },
    { x: left, y: centerY, kind: "edge-midpoint" },
    { x: centerX, y: centerY, kind: "center" },
  ];
}

export const SNAP_PRIORITY = { guideline: 0, object: 1, page: 2, grid: 3 };

export const SNAP_LABELS = {
  guideline: "Snap to Guideline",
  object: "Snap to Object",
  page: "Snap to Page",
  grid: "Snap to Grid",
};

// Builds line/point targets from page-percent geometry.
// modes: { guidelines, objects, page }
// guidelines: [{ id, axis: "vertical"|"horizontal", positionPct }]
// objects: renderable (flattened) objects; excludeIds excludes the moving set.
export function buildSnapTargets({ objects = [], guidelines = [], pageWidthPx, pageHeightPx, modes = {}, excludeIds = new Set() } = {}) {
  const vLines = [];
  const hLines = [];
  const points = [];
  if (modes.guidelines) {
    for (const guide of guidelines) {
      const pos = finite(guide?.positionPct, NaN);
      // Workspace guidelines may sit on the pasteboard. Their coordinates are
      // page-percent values and can legitimately be below 0 or above 100.
      if (!Number.isFinite(pos)) continue;
      const target = { pos, kind: "guideline", id: guide.id ?? null, label: SNAP_LABELS.guideline };
      if (guide.axis === "vertical") vLines.push(target);
      else if (guide.axis === "horizontal") hLines.push(target);
    }
  }
  if (modes.objects) {
    for (const object of objects) {
      if (!object || excludeIds.has(object.id) || object.visible === false) continue;
      for (const point of getObjectSnapPoints(object, pageWidthPx, pageHeightPx)) {
        points.push({ x: point.x, y: point.y, kind: "object", pointKind: point.kind, id: object.id, label: SNAP_LABELS.object });
      }
    }
  }
  if (modes.page) {
    for (const pos of [0, 50, 100]) {
      vLines.push({ pos, kind: "page", id: null, label: SNAP_LABELS.page });
      hLines.push({ pos, kind: "page", id: null, label: SNAP_LABELS.page });
    }
    for (const [x, y] of [[0, 0], [100, 0], [100, 100], [0, 100], [50, 50]]) {
      points.push({ x, y, kind: "page", pointKind: "center", id: null, label: SNAP_LABELS.page });
    }
  }
  return { vLines, hLines, points };
}

function betterSnap(candidate, best) {
  if (!best) return true;
  const epsilon = 1e-6;
  if (candidate.absDelta < best.absDelta - epsilon) return true;
  if (Math.abs(candidate.absDelta - best.absDelta) <= epsilon
    && (SNAP_PRIORITY[candidate.kind] ?? 9) < (SNAP_PRIORITY[best.kind] ?? 9)) return true;
  return false;
}

// Finds the best per-axis snap adjustment for a set of candidate points
// (page-percent) against the targets. radiusXPct/radiusYPct are the snap
// radii already converted from screen pixels. gridSizePct optionally adds
// lowest-priority grid line snapping at multiples of the grid size.
export function findSnapAdjustment(candidates = [], targets, radiusXPct = 0, radiusYPct = 0, gridSizePct = 0) {
  const result = { dx: 0, dy: 0, xSnap: null, ySnap: null, lines: [], markers: [], label: null };
  const usable = (candidates ?? []).filter((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y));
  if (!usable.length || !targets) return result;
  const radiusX = Math.max(0, finite(radiusXPct));
  const radiusY = Math.max(0, finite(radiusYPct));
  const grid = Math.max(0, finite(gridSizePct));

  let bestX = null;
  let bestY = null;
  usable.forEach((point, pointIndex) => {
    for (const line of targets.vLines ?? []) {
      const delta = line.pos - point.x;
      const candidate = { delta, absDelta: Math.abs(delta), kind: line.kind, label: line.label, targetPos: line.pos, point, pointIndex, isPoint: false };
      if (candidate.absDelta <= radiusX && betterSnap(candidate, bestX)) bestX = candidate;
    }
    for (const line of targets.hLines ?? []) {
      const delta = line.pos - point.y;
      const candidate = { delta, absDelta: Math.abs(delta), kind: line.kind, label: line.label, targetPos: line.pos, point, pointIndex, isPoint: false };
      if (candidate.absDelta <= radiusY && betterSnap(candidate, bestY)) bestY = candidate;
    }
    for (const target of targets.points ?? []) {
      const deltaX = target.x - point.x;
      const candidateX = { delta: deltaX, absDelta: Math.abs(deltaX), kind: target.kind, label: target.label, targetPos: target.x, point, pointIndex, isPoint: true };
      if (candidateX.absDelta <= radiusX && betterSnap(candidateX, bestX)) bestX = candidateX;
      const deltaY = target.y - point.y;
      const candidateY = { delta: deltaY, absDelta: Math.abs(deltaY), kind: target.kind, label: target.label, targetPos: target.y, point, pointIndex, isPoint: true };
      if (candidateY.absDelta <= radiusY && betterSnap(candidateY, bestY)) bestY = candidateY;
    }
    if (grid > 0) {
      const gridX = Math.round(point.x / grid) * grid;
      const candidateX = { delta: gridX - point.x, absDelta: Math.abs(gridX - point.x), kind: "grid", label: SNAP_LABELS.grid, targetPos: gridX, point, pointIndex, isPoint: false };
      if (candidateX.absDelta <= radiusX && betterSnap(candidateX, bestX)) bestX = candidateX;
      const gridY = Math.round(point.y / grid) * grid;
      const candidateY = { delta: gridY - point.y, absDelta: Math.abs(gridY - point.y), kind: "grid", label: SNAP_LABELS.grid, targetPos: gridY, point, pointIndex, isPoint: false };
      if (candidateY.absDelta <= radiusY && betterSnap(candidateY, bestY)) bestY = candidateY;
    }
  });

  if (bestX) {
    result.dx = bestX.delta;
    result.xSnap = bestX;
    result.lines.push({ axis: "v", pos: bestX.targetPos, kind: bestX.kind });
    result.markers.push({ x: bestX.targetPos, y: bestX.point.y + (bestY ? bestY.delta : 0), kind: bestX.kind });
  }
  if (bestY) {
    result.dy = bestY.delta;
    result.ySnap = bestY;
    result.lines.push({ axis: "h", pos: bestY.targetPos, kind: bestY.kind });
    result.markers.push({ x: bestX ? bestX.point.x + bestX.delta : bestY.point.x, y: bestY.targetPos, kind: bestY.kind });
  }
  const snapped = [bestX, bestY].filter(Boolean)
    .sort((a, b) => (SNAP_PRIORITY[a.kind] ?? 9) - (SNAP_PRIORITY[b.kind] ?? 9));
  result.label = snapped[0]?.label ?? null;
  return result;
}

export function unionAabb(aabbs = []) {
  const usable = aabbs.filter(Boolean);
  if (!usable.length) return null;
  const left = Math.min(...usable.map((box) => box.left));
  const top = Math.min(...usable.map((box) => box.top));
  const right = Math.max(...usable.map((box) => box.right));
  const bottom = Math.max(...usable.map((box) => box.bottom));
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    centerX: (left + right) / 2,
    centerY: (top + bottom) / 2,
  };
}

// Delta that moves `aabb` so it aligns with `reference` for the given kind.
// kind: "left" | "right" | "top" | "bottom" | "vcenter" | "hcenter"
export function alignmentDeltaFor(kind, aabb, reference) {
  if (!aabb || !reference) return { dx: 0, dy: 0 };
  switch (kind) {
    case "left": return { dx: reference.left - aabb.left, dy: 0 };
    case "right": return { dx: reference.right - aabb.right, dy: 0 };
    case "top": return { dx: 0, dy: reference.top - aabb.top };
    case "bottom": return { dx: 0, dy: reference.bottom - aabb.bottom };
    case "vcenter": return { dx: reference.centerX - aabb.centerX, dy: 0 };
    case "hcenter": return { dx: 0, dy: reference.centerY - aabb.centerY };
    default: return { dx: 0, dy: 0 };
  }
}

export const PAGE_CENTER_AABB = { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, centerX: 50, centerY: 50 };

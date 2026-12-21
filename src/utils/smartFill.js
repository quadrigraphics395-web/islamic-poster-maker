// UTF-8 planar boundary face extraction for Smart Fill.
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const key = (x, y) => x + "," + y;

function pointEquals(a, b, tolerance) {
  return Math.hypot(a.x - b.x, a.y - b.y) <= tolerance;
}

// Snap a point to the nearest existing vertex within tolerance, else append it.
function buildVertices(segments, gapTolerance) {
  const verts = [];
  const snap = (p) => {
    if (gapTolerance > 0) {
      for (let i = 0; i < verts.length; i++) {
        if (pointEquals(verts[i], p, gapTolerance)) return i;
      }
    }
    for (let i = 0; i < verts.length; i++) {
      if (pointEquals(verts[i], p, 1e-8)) return i;
    }
    verts.push(p);
    return verts.length - 1;
  };
  return { verts, snap };
}

// Split every segment at its intersection parameters, then snap endpoints and
// build the edge list. Coincident/overlapping collinear segments are merged by
// snapping shared endpoints within gapTolerance.
function buildEdges(segments, verts, snap) {
  const edges = [];
  for (const s of segments) {
    const params = [...s.ts].sort((a, b) => a - b);
    for (let i = 1; i < params.length; i++) {
      const at = (t) => ({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });
      const a = snap(at(params[i - 1]));
      const b = snap(at(params[i]));
      if (a !== b) edges.push([a, b]);
    }
  }
  return edges;
}

// Half-edge face traversal: for each directed edge, walk with the next edge
// rotated to the leftmost turn to bound each face. Keeps orientation-agnostic
// rings and filters by signed area.
function extractFacesFromEdges(verts, edges) {
  const adj = verts.map(() => []);
  for (const [a, b] of edges) {
    adj[a].push(b);
    adj[b].push(a);
  }
  for (let v = 0; v < adj.length; v++) {
    adj[v].sort((a, b) =>
      Math.atan2(verts[a].y - verts[v].y, verts[a].x - verts[v].x) -
      Math.atan2(verts[b].y - verts[v].y, verts[b].x - verts[v].x),
    );
  }
  const seen = new Set();
  const faces = [];
  for (const [a, b] of edges) {
    for (const [u, v] of [[a, b], [b, a]]) {
      let x = u;
      let y = v;
      const ring = [];
      const maxSteps = edges.length * 2 + 1;
      for (let guard = 0; guard < maxSteps; guard++) {
        const id = x + ":" + y;
        if (seen.has(id)) break;
        seen.add(id);
        ring.push(verts[x]);
        const list = adj[y];
        const k = list.indexOf(x);
        if (k < 0) break;
        const next = list[(k - 1 + list.length) % list.length];
        x = y;
        y = next;
        if (x === u && y === v) break;
      }
      if (ring.length >= 3) {
        let area = 0;
        for (let i = 0; i < ring.length; i++) {
          area += ring[i].x * ring[(i + 1) % ring.length].y - ring[(i + 1) % ring.length].x * ring[i].y;
        }
        if (area > 1e-7) faces.push(ring);
      }
    }
  }
  return faces;
}

export function extractPlanarFaces(input, { gapTolerance = 0.0, maxSegments = 12000, maxIntersections = 50000 } = {}) {
  const tolerance = Math.max(0, gapTolerance);
  let segments = [];
  for (const path of input) {
    if (!Array.isArray(path) || path.length < 2) continue;
    const closed = path.length > 2;
    const count = closed ? path.length : path.length - 1;
    for (let i = 0; i < count; i++) {
      const a = path[i];
      const b = path[(i + 1) % path.length];
      if (!a || !b) continue;
      if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-8) segments.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ts: [0, 1] });
    }
  }
  if (segments.length > maxSegments) throw new Error("Smart Fill boundary complexity limit exceeded.");

  // Snap segment endpoints that are within tolerance so small gaps along an
  // edge close and adjacent edges join into a continuous boundary. Each
  // endpoint snaps to the nearest already-snapped endpoint within tolerance.
  if (tolerance > 0) {
    const snappedEndpoints = []; // {x, y} canonical points
    const snapEndpoint = (p) => {
      for (const q of snappedEndpoints) {
        if (Math.hypot(p.x - q.x, p.y - q.y) <= tolerance) return { ...q };
      }
      snappedEndpoints.push({ x: p.x, y: p.y });
      return { ...p };
    };
    segments = segments.map((s) => ({ ...s, a: snapEndpoint(s.a), b: snapEndpoint(s.b) }));
  }

  const cell = Math.max(tolerance, 1);
  const grid = new Map();
  segments.forEach((s, i) => {
    const minX = Math.floor(Math.min(s.a.x, s.b.x) / cell);
    const maxX = Math.floor(Math.max(s.a.x, s.b.x) / cell);
    const minY = Math.floor(Math.min(s.a.y, s.b.y) / cell);
    const maxY = Math.floor(Math.max(s.a.y, s.b.y) / cell);
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const k = key(x, y);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
    }
  });

  const pairs = new Set();
  let hits = 0;
  for (const list of grid.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        let a = list[i];
        let b = list[j];
        if (a > b) [a, b] = [b, a];
        pairs.add(a + ":" + b);
      }
    }
  }
  for (const pair of pairs) {
    const [i, j] = pair.split(":").map(Number);
    const s = segments[i];
    const t = segments[j];
    const rx = s.b.x - s.a.x;
    const ry = s.b.y - s.a.y;
    const sx = t.b.x - t.a.x;
    const sy = t.b.y - t.a.y;
    const den = rx * sy - ry * sx;
    const qx = t.a.x - s.a.x;
    const qy = t.a.y - s.a.y;
    if (Math.abs(den) < 1e-12) {
      // Collinear overlaps need their endpoints inserted into both segments;
      // otherwise a shared edge can hide a T junction or leave a face open.
      if (Math.abs(qx * ry - qy * rx) > 1e-9) continue;
      const rLengthSquared = rx * rx + ry * ry;
      const sLengthSquared = sx * sx + sy * sy;
      if (rLengthSquared <= 1e-20 || sLengthSquared <= 1e-20) continue;
      for (const point of [t.a, t.b]) {
        const u = ((point.x - s.a.x) * rx + (point.y - s.a.y) * ry) / rLengthSquared;
        if (u >= -1e-9 && u <= 1 + 1e-9) s.ts.push(Math.max(0, Math.min(1, u)));
      }
      for (const point of [s.a, s.b]) {
        const v = ((point.x - t.a.x) * sx + (point.y - t.a.y) * sy) / sLengthSquared;
        if (v >= -1e-9 && v <= 1 + 1e-9) t.ts.push(Math.max(0, Math.min(1, v)));
      }
      continue;
    }
    const u = (qx * sy - qy * sx) / den;
    const v = (qx * ry - qy * rx) / den;
    if (u >= -1e-9 && u <= 1 + 1e-9 && v >= -1e-9 && v <= 1 + 1e-9) {
      s.ts.push(Math.max(0, Math.min(1, u)));
      t.ts.push(Math.max(0, Math.min(1, v)));
      if (++hits > maxIntersections) throw new Error("Smart Fill intersection limit exceeded.");
    }
  }

  const { verts, snap } = buildVertices(segments, tolerance);
  const rawEdges = buildEdges(segments, verts, snap);
  // Deduplicate coincident edges (including gap-merged neighbours) so adjacent
  // regions merge into one face instead of being split by a shared boundary.
  const edgeKey = ([a, b]) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const uniqueEdges = [];
  const seenEdges = new Set();
  for (const edge of rawEdges) {
    const k = edgeKey(edge);
    if (seenEdges.has(k)) continue;
    seenEdges.add(k);
    uniqueEdges.push(edge);
  }
  return extractFacesFromEdges(verts, uniqueEdges);
}

// Convenience: build a closed path ring from a list of {x,y} points (closing
// the ring automatically). Useful for tests and custom callers.
export function ringFromPoints(points) {
  return points.map((point) => ({ x: point.x, y: point.y }));
}

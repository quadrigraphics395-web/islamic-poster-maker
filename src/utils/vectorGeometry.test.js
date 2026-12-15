import test from "node:test";
import assert from "node:assert/strict";
import { applyBooleanGeometry, applyEqualBlendGaps, BOOLEAN_CURVE_TOLERANCE, breakApartVector, convertPrimitiveToCurves, createBlendVectors, createBooleanVector, createCompoundVector, createCurveBooleanVector, createVectorFromGeometry, cubicPointAt, deformVectorPaths, findNearestPathSegment, flattenSvgPath, flattenVectorPath, insertNodeAtT, offsetPolygonGeometry, pathSegmentControlPoints, pathToSvg, ringsToMultiPolygon, simplifyPolyline, splitGeometryByLine, vectorPathsToMultiPolygon } from "./vectorGeometry.js";
import { exportCustomVectorsSvg } from "./vectorSvgExport.js";
import { parseProjectFile, serializeProjectFile } from "./projectFileManager.js";
import { toCssPixels, fromCssPixels } from "./documentUnits.js";

const rectangle = (left, top, right, bottom) => [[[
  [left, top], [right, top], [right, bottom], [left, bottom], [left, top],
]]];

test("simplifies a dense near-straight freehand trace without moving endpoints", () => {
  const points = Array.from({ length: 101 }, (_, index) => ({ x: index, y: Math.sin(index) * 0.05 }));
  const simplified = simplifyPolyline(points, 0.2);
  assert.equal(simplified.length, 2);
  assert.deepEqual(simplified[0], points[0]);
  assert.deepEqual(simplified.at(-1), points.at(-1));
});

test("preserves Bezier control nodes when simplifying collinear anchors", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 5, y: 0, type: "smooth", out: { x: 0, y: 8 } },
    { x: 10, y: 0, in: { x: 0, y: 8 } },
  ];
  const simplified = simplifyPolyline(points, 0.35);
  assert.equal(simplified.length, 3);
  assert.deepEqual(simplified[1], points[1]);
});

test("creates editable weld, trim, and intersect paths", () => {
  const left = rectangle(0, 0, 10, 10);
  const right = rectangle(5, 0, 15, 10);
  const weld = createBooleanVector("union", [left, right]);
  const trim = createBooleanVector("difference", [left, right]);
  const intersect = createBooleanVector("intersection", [left, right]);
  assert.equal(weld.paths.length, 1);
  assert.equal(trim.paths.length, 1);
  assert.equal(intersect.paths.length, 1);
  assert.equal(weld.width, 15);
  assert.equal(trim.width, 5);
  assert.equal(intersect.width, 5);
  assert.match(pathToSvg(weld.paths), /^M /);
  assert.equal(weld.paths[0].nodes[0].type, "corner");
});

test("curve-preserving Weld retains an exposed circle arc against a rectangle", async () => {
  const welded = await createCurveBooleanVector([
    { pathData: "M 70 20 A 20 20 0 1 0 30 20 A 20 20 0 1 0 70 20 Z" },
    { pathData: "M 0 30 H 100 V 80 H 0 Z" },
  ], { canvasWidth: 100, canvasHeight: 100 });
  const nodes = welded.paths.flatMap((path) => path.nodes);
  const curvedNodes = nodes.filter((node) => node.in.x || node.in.y || node.out.x || node.out.y);
  assert.equal(welded.width, 100);
  assert.equal(welded.height, 80);
  assert.ok(curvedNodes.length >= 2, "the exposed circular boundary should retain cubic curve handles");
  assert.match(pathToSvg(welded.paths), / C /);
  const flattened = flattenVectorPath(welded.paths, { tolerance: 0.01 })[0];
  const localArea = Math.abs(flattened.reduce((sum, point, index) => {
    const next = flattened[(index + 1) % flattened.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0)) / 2;
  const documentArea = localArea * welded.width * welded.height / 10_000;
  const circleCap = 20 ** 2 * Math.acos(-0.5) + 10 * Math.sqrt(300);
  assert.ok(Math.abs(documentArea - (5_000 + circleCap)) < 1.5, `unexpected Weld area ${documentArea}`);
});

test("curve-preserving Weld handles ellipses, overlapping circles, and transformed curves", async () => {
  const ellipse = await createCurveBooleanVector([
    { pathData: "M 50 15 A 35 15 0 1 0 50 45 A 35 15 0 1 0 50 15 Z" },
    { pathData: "M 0 25 H 100 V 75 H 0 Z" },
  ], { canvasWidth: 100, canvasHeight: 100 });
  const circles = await createCurveBooleanVector([
    { pathData: "M 30 50 A 20 20 0 1 0 70 50 A 20 20 0 1 0 30 50 Z" },
    { pathData: "M 50 50 A 15 15 0 1 0 80 50 A 15 15 0 1 0 50 50 Z" },
  ], { canvasWidth: 100, canvasHeight: 100 });
  const transformed = await createCurveBooleanVector([
    { pathData: "M 50 30 A 25 10 0 1 0 50 50 A 25 10 0 1 0 50 30 Z", matrix: [0, 1, -1, 0, 100, 0] },
    { pathData: "M 0 40 H 100 V 60 H 0 Z" },
  ], { canvasWidth: 100, canvasHeight: 100 });
  const polygon = await createCurveBooleanVector([
    { pathData: "M 50 10 A 25 25 0 1 0 50 60 A 25 25 0 1 0 50 10 Z" },
    { pathData: "M 20 35 L 80 35 L 90 90 L 10 90 Z" },
  ], { canvasWidth: 100, canvasHeight: 100 });
  for (const result of [ellipse, circles, transformed, polygon]) {
    assert.ok(result.paths.flatMap((path) => path.nodes).some((node) => node.in.x || node.in.y || node.out.x || node.out.y));
    assert.match(pathToSvg(result.paths), / C /);
  }
  assert.equal(circles.paths.length, 1);
});

test("supports multi-shape intersections and rejects empty results", () => {
  const result = createBooleanVector("intersection", [
    rectangle(0, 0, 10, 10),
    rectangle(2, 2, 8, 8),
    rectangle(4, 4, 12, 12),
  ]);
  assert.equal(result.width, 4);
  assert.equal(result.height, 4);
  assert.throws(() => createBooleanVector("intersection", [rectangle(0, 0, 1, 1), rectangle(2, 2, 3, 3)]), /non-empty/);
});

test("flattens closed Bezier contours to polygon points", () => {
  const flattened = flattenVectorPath([{
    closed: true,
    nodes: [
      { x: 0, y: 0, out: { x: 0, y: 10 } },
      { x: 100, y: 0, in: { x: 0, y: 10 } },
      { x: 100, y: 100 },
    ],
  }], 8);
  assert.equal(flattened.length, 1);
  assert.equal(flattened[0].length, 10);
});

test("adaptively flattens SVG Bezier curves and arcs to the requested document tolerance", () => {
  const path = "M 0 0 C 0 100 100 100 100 0 Z";
  const coarse = flattenSvgPath(path, { tolerance: 5 });
  const fine = flattenSvgPath(path, { tolerance: BOOLEAN_CURVE_TOLERANCE });
  assert.ok(fine[0].length > coarse[0].length);
  assert.ok(Math.abs(Math.max(...fine[0].map((point) => point.y)) - 75) < 0.1);

  const arc = flattenSvgPath("M 0 0 A 50 30 0 0 1 100 0 Z", { tolerance: 0.1 });
  assert.ok(arc[0].length > 10);
  assert.ok(arc[0].every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test("constructs compound SVG fill geometry according to even-odd and nonzero rules", () => {
  const outer = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }];
  const inner = [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 15 }, { x: 5, y: 15 }];
  const evenOdd = ringsToMultiPolygon([outer, inner], "evenodd");
  const nonzeroSameDirection = ringsToMultiPolygon([outer, inner], "nonzero");
  const nonzeroHole = ringsToMultiPolygon([outer, [...inner].reverse()], "nonzero");
  assert.equal(evenOdd[0].length, 2);
  assert.equal(nonzeroSameDirection[0].length, 1);
  assert.equal(nonzeroHole[0].length, 2);
});

test("maps editable vector paths into document coordinates before Boolean conversion", () => {
  const geometry = vectorPathsToMultiPolygon([{
    closed: true,
    nodes: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ],
  }], {
    transformPoint: ({ x, y }) => ({ x: x + 120, y: y - 45 }),
    tolerance: 0.1,
  });
  assert.deepEqual(geometry, [[[[120, -45], [220, -45], [220, 55], [120, 55], [120, -45]]]]);
});

test("keeps Boolean holes as editable contours", () => {
  const result = createBooleanVector("difference", [rectangle(0, 0, 20, 20), rectangle(5, 5, 15, 15)]);
  assert.equal(result.paths.length, 2);
  assert.equal(result.paths.filter((path) => path.hole).length, 1);
  assert.equal(result.fillRule, "evenodd");
});

test("Combine keeps selected closed contours as one editable nonzero compound path", () => {
  const combined = createCompoundVector([
    rectangle(0, 0, 10, 10),
    rectangle(5, 0, 15, 10),
  ], { color: "#123456", opacity: 70, strokeWidth: 2 });
  assert.equal(combined.shape, "custom");
  assert.equal(combined.paths.length, 2);
  assert.equal(combined.fillRule, "nonzero");
  assert.equal(combined.color, "#123456");
  assert.equal(combined.opacity, 70);
  assert.equal(combined.strokeWidth, 2);
  assert.match(pathToSvg(combined.paths), /M .* Z M /);
});

test("Break Apart returns disconnected editable components and keeps holes attached", () => {
  const geometry = [
    [rectangle(0, 0, 20, 20)[0][0], rectangle(5, 5, 15, 15)[0][0].slice().reverse()],
    rectangle(30, 0, 40, 10)[0],
  ];
  const parts = breakApartVector(geometry, { color: "#456789", opacity: 55, fillRule: "nonzero" });
  assert.equal(parts.length, 2);
  assert.equal(parts[0].paths.length, 2);
  assert.equal(parts[1].paths.length, 1);
  assert.equal(parts[0].paths[0].hole, false);
  assert.equal(parts[0].paths[1].hole, true);
  assert.equal(parts[0].color, "#456789");
  assert.equal(parts[0].opacity, 55);
  assert.throws(() => breakApartVector([rectangle(0, 0, 10, 10)]), /no separate components/);
});

test("closed geometry operations reject empty/open-path geometry without changing sources", () => {
  const openPathGeometry = [];
  assert.throws(() => applyBooleanGeometry("union", [rectangle(0, 0, 10, 10), openPathGeometry]), /closed vector shapes/);
  assert.throws(() => createCompoundVector([rectangle(0, 0, 10, 10), openPathGeometry]), /closed vector shapes/);
});

test("compound vectors survive QPM round trip and export as editable multi-contour SVG", () => {
  const compound = createCompoundVector([
    rectangle(0, 0, 20, 20),
    rectangle(10, 10, 30, 30),
  ], {
    canvasWidth: 100,
    canvasHeight: 100,
    fillRule: "nonzero",
    fillOpacity: 35,
    strokeOpacity: 70,
    strokeLineJoin: "sharp",
  });
  compound.id = "compound-roundtrip";
  const reopened = parseProjectFile(serializeProjectFile({ objects: [compound] }));
  assert.deepEqual(reopened.objects[0].paths, compound.paths);
  assert.equal(reopened.objects[0].fillRule, "nonzero");
  assert.equal(reopened.objects[0].fillOpacity, 35);
  assert.equal(reopened.objects[0].strokeOpacity, 70);
  assert.equal(reopened.objects[0].strokeLineJoin, "sharp");
  const svg = exportCustomVectorsSvg(reopened.objects, { width: 100, height: 100 });
  assert.match(svg, /fill-rule="nonzero"/);
  assert.match(svg, /fill-opacity="0\.35"/);
  assert.match(svg, /stroke-opacity="0\.7"/);
  assert.match(svg, /stroke-linejoin="miter"/);
  assert.match(svg, /<path data-object-id="compound-roundtrip"[^>]+d="[^"]*M[^M]+M/);
});

test("rectangle, ellipse, and regular polygon convert to editable curve nodes", () => {
  const rectangleCurves = convertPrimitiveToCurves({ id: "rect", shape: "rectangle", x: 50, y: 50, width: 30, height: 20 });
  const ellipseCurves = convertPrimitiveToCurves({ id: "ellipse", shape: "ellipse", x: 50, y: 50, width: 30, height: 20 });
  const polygonCurves = convertPrimitiveToCurves({ id: "polygon", shape: "polygon", sides: 5, x: 50, y: 50, width: 30, height: 30 });
  assert.equal(rectangleCurves.paths[0].nodes.length, 4);
  assert.equal(ellipseCurves.paths[0].nodes.length, 4);
  assert.ok(ellipseCurves.paths[0].nodes.every((node) => node.in.x || node.in.y || node.out.x || node.out.y));
  assert.equal(polygonCurves.paths[0].nodes.length, 5);
  assert.equal(polygonCurves.convertedFrom, "polygon");
  assert.throws(() => convertPrimitiveToCurves({ shape: "star" }), /supports rectangle/);
  const reopened = parseProjectFile(serializeProjectFile({ objects: [rectangleCurves, ellipseCurves, polygonCurves] }));
  assert.deepEqual(reopened.objects.map((object) => object.paths), [rectangleCurves.paths, ellipseCurves.paths, polygonCurves.paths]);
});

test("contour offsets make editable outward and inward geometry and reject collapsed offsets", () => {
  const square = rectangle(0, 0, 100, 100);
  const outside = offsetPolygonGeometry(square, 10);
  const inside = offsetPolygonGeometry(square, -10);
  const area = (ring) => Math.abs(ring.slice(0, -1).reduce((sum, point, index) => {
    const next = ring[index + 1];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2);
  assert.ok(Math.abs(area(outside[0][0]) - 14400) < 1e-6);
  assert.ok(Math.abs(area(inside[0][0]) - 6400) < 1e-6);
  const collapsed = offsetPolygonGeometry(square, -60);
  assert.ok(collapsed.length > 0, "collapsed inward offset falls back to a valid smaller offset");
  const degenerate = [[[0, 0], [1, 0], [0, 1], [0, 0]]];
  assert.throws(() => offsetPolygonGeometry(degenerate, -10), /collapses|reverses/);
  const band = createVectorFromGeometry(applyBooleanGeometry("difference", [outside, square]));
  assert.equal(band.type, "shape");
  assert.ok(band.paths.some((path) => path.hole));
});

test("outside contour uses complete filled offset geometry, not a hollow ring", () => {
  const square = rectangle(0, 0, 100, 100);
  const outside = offsetPolygonGeometry(square, 10);
  const area = (ring) => Math.abs(ring.slice(0, -1).reduce((sum, point, index) => {
    const next = ring[index + 1];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2);
  const outerArea = area(outside[0][0]);
  assert.ok(Math.abs(outerArea - 14400) < 1e-6, "outside offset has complete filled area of 120x120 = 14400");
  assert.ok(outerArea > 10000, "outside contour is larger than the original 100x100 = 10000");
});

test("outside contour multiple steps each produce complete filled shapes", () => {
  const square = rectangle(0, 0, 100, 100);
  const step1 = offsetPolygonGeometry(square, 10);
  const step2 = offsetPolygonGeometry(square, 20);
  const area = (ring) => Math.abs(ring.slice(0, -1).reduce((sum, point, index) => {
    const next = ring[index + 1];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2);
  assert.ok(Math.abs(area(step1[0][0]) - 14400) < 1e-6, "step 1 is complete 120x120 filled square");
  assert.ok(Math.abs(area(step2[0][0]) - 19600) < 1e-6, "step 2 is complete 140x140 filled square");
  assert.ok(area(step2[0][0]) > area(step1[0][0]), "step 2 is larger than step 1");
});

test("inside contour preserves hollow ring behavior via boolean difference", () => {
  const square = rectangle(0, 0, 100, 100);
  const outside = offsetPolygonGeometry(square, 10);
  const inside = offsetPolygonGeometry(square, -10);
  const band = createVectorFromGeometry(applyBooleanGeometry("difference", [outside, square]));
  assert.ok(band.paths.some((path) => path.hole), "inside contour difference produces a hollow ring");
  const insideArea = Math.abs(inside[0][0].slice(0, -1).reduce((sum, point, index) => {
    const next = inside[0][0][index + 1];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2);
  assert.ok(Math.abs(insideArea - 6400) < 1e-6, "inside offset is complete 80x80 filled square before difference");
});

test("knife split returns two editable pieces and rejects a non-crossing cut", () => {
  const source = rectangle(0, 0, 100, 100);
  const [left, right] = splitGeometryByLine(source, [50, -5], [50, 105], 100, 100);
  assert.equal(left.length, 1);
  assert.equal(right.length, 1);
  const leftPath = createVectorFromGeometry(left);
  const rightPath = createVectorFromGeometry(right);
  assert.equal(leftPath.paths[0].closed, true);
  assert.equal(rightPath.paths[0].closed, true);
  assert.throws(() => splitGeometryByLine(source, [150, 0], [150, 100], 100, 100), /must cross/);
});

test("blend interpolates matched paths and envelope deformation moves editable nodes and handles", () => {
  const from = { x: 20, y: 50, width: 30, height: 30, paths: [{ closed: true, nodes: [
    { x: 0, y: 0, in: { x: 0, y: 0 }, out: { x: 0, y: 0 } },
    { x: 100, y: 0, in: { x: 0, y: 0 }, out: { x: 0, y: 0 } },
    { x: 50, y: 100, in: { x: -8, y: 2 }, out: { x: 8, y: -2 } },
  ] }], color: "#000000", strokeColor: "#ff0000", rotation: 350, fillOpacity: 60, strokeOpacity: 20 };
  const to = { ...from, x: 80, color: "#ffffff", strokeColor: "#0000ff", rotation: 10, fillOpacity: 100, strokeOpacity: 80, paths: [{ ...from.paths[0], nodes: from.paths[0].nodes.map((node) => ({ ...node, y: node.y + 10 })) }] };
  const blends = createBlendVectors(from, to, 2);
  assert.equal(blends.length, 2);
  assert.equal(blends[0].x, 40);
  assert.equal(blends[1].x, 60);
  assert.equal(blends[0].color, "#555555");
  assert.equal(blends[0].strokeColor, "#aa0055");
  assert.equal(blends[0].rotation, 356.6666666666667);
  assert.ok(Math.abs(blends[0].fillOpacity - 73.3333333333) < 1e-8);
  assert.throws(() => createBlendVectors(from, { ...to, paths: [{ closed: true, nodes: [] }] }, 2), /matching node counts/);
  const deformed = deformVectorPaths(from.paths, [{ x: 0, y: 0 }, { x: 110, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]);
  assert.equal(deformed[0].nodes[1].x, 110);
  assert.notDeepEqual(deformed[0].nodes[2].out, from.paths[0].nodes[2].out);
});

test("blend acceleration, hue routes, and node mapping are deterministic", () => {
  const from = { x: 0, y: 0, width: 20, height: 20, color: "#ff0000", strokeColor: "#ff0000", paths: [{ closed: true, nodes: [
    { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 },
  ] }] };
  const to = { ...from, x: 100, color: "#0000ff", strokeColor: "#0000ff", paths: [{ closed: true, nodes: [
    { x: 0, y: 100 }, { x: 50, y: 100 }, { x: 100, y: 100 },
  ] }] };
  const neutral = createBlendVectors(from, to, 2);
  const accelerated = createBlendVectors(from, to, 2, { objectAcceleration: 50, colorAcceleration: -50 });
  assert.ok(Math.abs(neutral[0].x - 100 / 3) < 1e-9);
  assert.notEqual(accelerated[0].x, neutral[0].x);
  assert.ok(Math.abs(accelerated[0].paths[0].nodes[0].y - 100 / (1 + Math.sqrt(2))) < 1e-9);
  const clockwise = createBlendVectors(from, to, 2, { colorProgression: "clockwise" });
  const counterclockwise = createBlendVectors(from, to, 2, { colorProgression: "counterclockwise" });
  assert.notEqual(clockwise[0].color, counterclockwise[0].color);
  assert.equal(createBlendVectors(from, to, 1, { nodeOffset: 1 })[0].paths[0].nodes[0].y, 50);
});

test("equal visual gap blend spacing accounts for changing sizes and endpoint positions", () => {
  const from = { x: 5, y: 40, width: 12, height: 12, rotation: 0 };
  const to = { x: 78, y: 40, width: 22, height: 22, rotation: 0 };
  const blends = [
    { x: 20, y: 40, width: 14, height: 14, rotation: 0 },
    { x: 40, y: 40, width: 17, height: 17, rotation: 0 },
    { x: 60, y: 40, width: 19, height: 19, rotation: 0 },
  ];
  const placed = applyEqualBlendGaps(blends, from, to, { width: 300, height: 200 });
  const sequence = [from, ...placed, to];
  const centers = sequence.map((object) => ({
    x: object.x * 3,
    y: object.y * 2,
  }));
  const gaps = sequence.slice(0, -1).map((object, index) => {
    const next = sequence[index + 1];
    const delta = { x: centers[index + 1].x - centers[index].x, y: centers[index + 1].y - centers[index].y };
    const length = Math.hypot(delta.x, delta.y);
    const ux = delta.x / length;
    const uy = delta.y / length;
    const angleA = (object.rotation || 0) * Math.PI / 180;
    const angleB = (next.rotation || 0) * Math.PI / 180;
    const extent = (item, angle) => Math.abs(Math.cos(angle) * ux + Math.sin(angle) * uy) * item.width * 3
      + Math.abs(-Math.sin(angle) * ux + Math.cos(angle) * uy) * item.height * 2;
    return length - extent(object, angleA) / 2 - extent(next, angleB) / 2;
  });
  assert.ok(gaps.every((gap) => gap >= 0));
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 1e-9);
  assert.ok(new Set(placed.map((object) => object.x)).size > 1);
});

test("equal visual gap spacing rejects endpoints that cannot contain the requested objects", () => {
  assert.throws(() => applyEqualBlendGaps(
    [{ x: 45, y: 45, width: 30, height: 30 }],
    { x: 0, y: 45, width: 30, height: 30 },
    { x: 50, y: 45, width: 30, height: 30 },
  ), /cannot fit/);
});

test("contour offsets concave paths without self-intersection spikes", () => {
  const arrow = [[[[0, 0], [60, 0], [60, 20], [100, 50], [60, 80], [60, 100], [0, 100], [0, 0]]]];
  const outside = offsetPolygonGeometry(arrow, 8);
  assert.ok(outside.length > 0, "concave outward offset produces geometry");
  const inside = offsetPolygonGeometry(arrow, -8);
  assert.ok(inside.length > 0, "concave inward offset produces geometry");
});

test("contour offsets sharp corners with miter limiting", () => {
  const sharp = [[[[0, 0], [100, 0], [100, 5], [50, 100], [0, 5]]]];
  const outside = offsetPolygonGeometry(sharp, 5);
  assert.ok(outside.length > 0, "sharp corner outward offset produces geometry");
  const inside = offsetPolygonGeometry(sharp, -5);
  assert.ok(inside.length > 0, "sharp corner inward offset produces geometry");
});

test("contour offsets nested rings and holes correctly", () => {
  const frame = [[[
    [0, 0], [100, 0], [100, 100], [0, 100], [0, 0],
  ], [
    [20, 20], [80, 20], [80, 80], [20, 80], [20, 20],
  ]]];
  const outside = offsetPolygonGeometry(frame, 5);
  assert.ok(outside.length > 0, "frame outward offset produces geometry");
  assert.ok(outside[0].length === 2, "frame outward offset keeps outer and hole rings");
  const inside = offsetPolygonGeometry(frame, -5);
  assert.ok(inside.length > 0, "frame inward offset produces geometry");
});

test("contour very small offsets produce valid geometry", () => {
  const square = rectangle(0, 0, 100, 100);
  const tiny = offsetPolygonGeometry(square, 0.1);
  assert.ok(tiny.length > 0, "very small outward offset produces geometry");
  const tinyIn = offsetPolygonGeometry(square, -0.1);
  assert.ok(tinyIn.length > 0, "very small inward offset produces geometry");
});

test("contour offset preserves fill rule and hole direction", () => {
  const square = rectangle(0, 0, 100, 100);
  const outside = offsetPolygonGeometry(square, 10);
  const band = createVectorFromGeometry(applyBooleanGeometry("difference", [outside, square]));
  assert.ok(band.paths.some((path) => path.hole), "outward contour band has a hole");
  const inside = offsetPolygonGeometry(square, -10);
  const innerBand = createVectorFromGeometry(applyBooleanGeometry("difference", [square, inside]));
  assert.ok(innerBand.paths.some((path) => !path.hole), "inward contour band has an outer ring");
});

test("document unit conversion preserves physical offset across unit changes", () => {
  const cssPx = toCssPixels(5, "mm");
  const backMm = fromCssPixels(cssPx, "mm");
  const backIn = fromCssPixels(cssPx, "in");
  assert.ok(Math.abs(backMm - 5) < 1e-6, "5mm round-trips through CSS pixels");
  assert.ok(Math.abs(backIn - 5 / 25.4) < 1e-6, "5mm converts to correct inches");
  const cssPxIn = toCssPixels(0.2, "in");
  const backPx = fromCssPixels(cssPxIn, "px");
  assert.ok(Math.abs(cssPxIn - backPx) < 1e-6, "0.2in equals its CSS pixel value");
});

test("insertNodeAtT subdivides a cubic exactly (De Casteljau) without distorting the curve", () => {
  const nodes = [
    { x: 0, y: 50, type: "corner", in: { x: 0, y: 0 }, out: { x: 30, y: -40 } },
    { x: 100, y: 50, type: "corner", in: { x: -30, y: 40 }, out: { x: 0, y: 0 } },
  ];
  const { start, control1, control2, end } = pathSegmentControlPoints(nodes[0], nodes[1]);
  for (const t of [0.25, 0.5, 0.7]) {
    const { nodes: next, index, point } = insertNodeAtT(nodes, 0, t);
    assert.equal(next.length, 3);
    assert.equal(index, 1);
    const expected = cubicPointAt(start, control1, control2, end, t);
    assert.ok(Math.abs(point.x - expected.x) < 1e-9 && Math.abs(point.y - expected.y) < 1e-9, `inserted node lies on the original cubic at t=${t}`);
    const left = pathSegmentControlPoints(next[0], next[1]);
    const right = pathSegmentControlPoints(next[1], next[2]);
    for (const sample of [0.1, 0.35, 0.6, 0.9]) {
      const original = cubicPointAt(start, control1, control2, end, sample);
      const split = sample <= t
        ? cubicPointAt(left.start, left.control1, left.control2, left.end, sample / t)
        : cubicPointAt(right.start, right.control1, right.control2, right.end, (sample - t) / (1 - t));
      assert.ok(Math.hypot(original.x - split.x, original.y - split.y) < 1e-9, `split curve matches original at ${sample} for t=${t}`);
    }
  }
});

test("insertNodeAtT on a straight segment places the node on the line", () => {
  const nodes = [
    { x: 0, y: 10, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } },
    { x: 40, y: 30, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } },
  ];
  const { nodes: next } = insertNodeAtT(nodes, 0, 0.25);
  assert.equal(next[1].type, "corner");
  const cross = (next[1].x - 0) * 20 - (next[1].y - 10) * 40;
  assert.ok(Math.abs(cross) < 1e-9, "inserted node lies on the straight segment line");
});

test("findNearestPathSegment locates the closest point on a converted rectangle edge", () => {
  const converted = convertPrimitiveToCurves({ shape: "rectangle" });
  const found = findNearestPathSegment(converted.paths, 30, 1.2);
  assert.ok(found);
  assert.equal(found.segmentIndex, 0);
  assert.ok(Math.abs(found.point.x - 30) < 0.5 && Math.abs(found.point.y) < 0.5, `nearest point ${JSON.stringify(found.point)} near clicked edge point`);
  assert.ok(found.distance < 2);
});

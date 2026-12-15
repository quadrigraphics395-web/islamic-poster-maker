import polygonClipping from "polygon-clipping";
import svgPathParser from "svg-path-parser";
import { interpolateHexColor } from "./colorPalette.js";

export const BOOLEAN_CURVE_TOLERANCE = 0.1;

const MAX_FLATTENED_POINTS = 50_000;
const MAX_CURVE_DEPTH = 18;
const MAX_FILL_REGIONS = 5_000;

const distance = (left, right) => Math.hypot(left.x - right.x, left.y - right.y);
const midpoint = (left, right) => ({ x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 });
const samePoint = (left, right) => Math.abs(left.x - right.x) < 1e-12 && Math.abs(left.y - right.y) < 1e-12;

function pointLineDistance(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return distance(point, start);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy);
}

function simplifyRange(points, first, last, tolerance, keep) {
  let maximum = tolerance;
  let index = -1;
  for (let cursor = first + 1; cursor < last; cursor += 1) {
    const deviation = pointLineDistance(points[cursor], points[first], points[last]);
    if (deviation > maximum) {
      maximum = deviation;
      index = cursor;
    }
  }
  if (index < 0) return;
  keep.add(index);
  simplifyRange(points, first, index, tolerance, keep);
  simplifyRange(points, index, last, tolerance, keep);
}

export function simplifyPolyline(points, tolerance = 0.35) {
  if (points.length <= 2) return points.map((point) => ({ ...point }));
  const protectedIndices = points.map((point, index) => (
    point.type === "smooth" || point.in?.x || point.in?.y || point.out?.x || point.out?.y ? index : -1
  )).filter((index) => index >= 0);
  const anchors = [...new Set([0, ...protectedIndices, points.length - 1])].sort((a, b) => a - b);
  const keep = new Set(anchors);
  for (let index = 0; index < anchors.length - 1; index += 1) {
    simplifyRange(points, anchors[index], anchors[index + 1], tolerance, keep);
  }
  return [...keep].sort((a, b) => a - b).map((index) => ({ ...points[index] }));
}

function cubicPoint(start, control1, control2, end, t) {
  const inverse = 1 - t;
  return {
    x: inverse ** 3 * start.x + 3 * inverse ** 2 * t * control1.x + 3 * inverse * t ** 2 * control2.x + t ** 3 * end.x,
    y: inverse ** 3 * start.y + 3 * inverse ** 2 * t * control1.y + 3 * inverse * t ** 2 * control2.y + t ** 3 * end.y,
  };
}

function normalizeFlattenOptions(options = {}) {
  const settings = typeof options === "number" ? { tolerance: options } : options;
  const tolerance = Number(settings.tolerance ?? BOOLEAN_CURVE_TOLERANCE);
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error("Curve tolerance must be a positive finite number.");
  return {
    tolerance,
    maxPoints: settings.maxPoints ?? MAX_FLATTENED_POINTS,
    transformPoint: settings.transformPoint ?? ((point) => point),
    closeOpen: settings.closeOpen !== false,
  };
}

function mapFinitePoint(point, transformPoint) {
  const mapped = transformPoint(point);
  if (!Number.isFinite(mapped?.x) || !Number.isFinite(mapped?.y)) {
    throw new Error("Vector geometry contains a non-finite coordinate.");
  }
  return { x: mapped.x, y: mapped.y };
}

function appendPoint(points, point, maxPoints) {
  if (!points.length || !samePoint(points.at(-1), point)) {
    if (points.length >= maxPoints) throw new Error("Vector curves are too complex to process safely.");
    points.push(point);
  }
}

function flattenCubic(start, control1, control2, end, tolerance, output, maxPoints, depth = 0) {
  const flatness = Math.max(pointLineDistance(control1, start, end), pointLineDistance(control2, start, end));
  if (flatness <= tolerance) {
    appendPoint(output, end, maxPoints);
    return;
  }
  if (depth >= MAX_CURVE_DEPTH) throw new Error("Vector curve flattening exceeded its safe precision limit.");

  const startControl = midpoint(start, control1);
  const controlMiddle = midpoint(control1, control2);
  const endControl = midpoint(control2, end);
  const leftMiddle = midpoint(startControl, controlMiddle);
  const rightMiddle = midpoint(controlMiddle, endControl);
  const split = midpoint(leftMiddle, rightMiddle);
  flattenCubic(start, startControl, leftMiddle, split, tolerance, output, maxPoints, depth + 1);
  flattenCubic(split, rightMiddle, endControl, end, tolerance, output, maxPoints, depth + 1);
}

export function flattenVectorPath(paths, options = {}) {
  const legacySubdivisions = typeof options === "number" ? Math.max(1, Math.floor(options)) : null;
  const { tolerance, maxPoints, transformPoint } = normalizeFlattenOptions(options);
  let pointCount = 0;
  return paths.filter((path) => path.closed && path.nodes.length >= 3).map((path) => {
    const points = [];
    const nodes = path.nodes;
    nodes.forEach((node, index) => {
      const next = nodes[(index + 1) % nodes.length];
      const start = mapFinitePoint(node, transformPoint);
      const end = mapFinitePoint(next, transformPoint);
      if (!points.length) appendPoint(points, start, maxPoints - pointCount);
      if (node.out?.x || node.out?.y || next.in?.x || next.in?.y) {
        const control1 = mapFinitePoint({ x: node.x + (node.out?.x ?? 0), y: node.y + (node.out?.y ?? 0) }, transformPoint);
        const control2 = mapFinitePoint({ x: next.x + (next.in?.x ?? 0), y: next.y + (next.in?.y ?? 0) }, transformPoint);
        if (legacySubdivisions) {
          for (let step = 1; step <= legacySubdivisions; step += 1) {
            appendPoint(points, cubicPoint(start, control1, control2, end, step / legacySubdivisions), maxPoints - pointCount);
          }
        } else {
          flattenCubic(start, control1, control2, end, tolerance, points, maxPoints - pointCount);
        }
      } else {
        appendPoint(points, end, maxPoints - pointCount);
      }
    });
    if (points.length > 1 && samePoint(points[0], points.at(-1))) points.pop();
    pointCount += points.length;
    if (pointCount > maxPoints) throw new Error("Vector curves are too complex to process safely.");
    return points;
  });
}

function arcParameters(start, end, command) {
  let rx = Math.abs(command.rx);
  let ry = Math.abs(command.ry);
  if (samePoint(start, end)) return null;
  if (rx === 0 || ry === 0) return null;

  const phi = (command.xAxisRotation * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const halfX = (start.x - end.x) / 2;
  const halfY = (start.y - end.y) / 2;
  const xPrime = cosPhi * halfX + sinPhi * halfY;
  const yPrime = -sinPhi * halfX + cosPhi * halfY;
  const scale = (xPrime ** 2) / (rx ** 2) + (yPrime ** 2) / (ry ** 2);
  if (scale > 1) {
    const factor = Math.sqrt(scale);
    rx *= factor;
    ry *= factor;
  }

  const numerator = Math.max(0, rx ** 2 * ry ** 2 - rx ** 2 * yPrime ** 2 - ry ** 2 * xPrime ** 2);
  const denominator = rx ** 2 * yPrime ** 2 + ry ** 2 * xPrime ** 2;
  const direction = command.largeArc === command.sweep ? -1 : 1;
  const factor = denominator === 0 ? 0 : direction * Math.sqrt(numerator / denominator);
  const centerPrimeX = factor * (rx * yPrime) / ry;
  const centerPrimeY = factor * (-ry * xPrime) / rx;
  const centerX = cosPhi * centerPrimeX - sinPhi * centerPrimeY + (start.x + end.x) / 2;
  const centerY = sinPhi * centerPrimeX + cosPhi * centerPrimeY + (start.y + end.y) / 2;
  const startVector = { x: (xPrime - centerPrimeX) / rx, y: (yPrime - centerPrimeY) / ry };
  const endVector = { x: (-xPrime - centerPrimeX) / rx, y: (-yPrime - centerPrimeY) / ry };
  let delta = Math.atan2(
    startVector.x * endVector.y - startVector.y * endVector.x,
    startVector.x * endVector.x + startVector.y * endVector.y,
  );
  if (!command.sweep && delta > 0) delta -= 2 * Math.PI;
  if (command.sweep && delta < 0) delta += 2 * Math.PI;

  return {
    centerX,
    centerY,
    rx,
    ry,
    cosPhi,
    sinPhi,
    startAngle: Math.atan2(startVector.y, startVector.x),
    delta,
  };
}

function arcPoint(arc, angle) {
  return {
    x: arc.centerX + arc.cosPhi * arc.rx * Math.cos(angle) - arc.sinPhi * arc.ry * Math.sin(angle),
    y: arc.centerY + arc.sinPhi * arc.rx * Math.cos(angle) + arc.cosPhi * arc.ry * Math.sin(angle),
  };
}

function flattenArc(arc, startAngle, endAngle, tolerance, output, transformPoint, maxPoints, depth = 0) {
  const start = mapFinitePoint(arcPoint(arc, startAngle), transformPoint);
  const end = mapFinitePoint(arcPoint(arc, endAngle), transformPoint);
  const span = endAngle - startAngle;
  const quarter = mapFinitePoint(arcPoint(arc, startAngle + span / 4), transformPoint);
  const middle = mapFinitePoint(arcPoint(arc, startAngle + span / 2), transformPoint);
  const threeQuarter = mapFinitePoint(arcPoint(arc, startAngle + span * 3 / 4), transformPoint);
  const flatness = Math.max(
    pointLineDistance(quarter, start, end),
    pointLineDistance(middle, start, end),
    pointLineDistance(threeQuarter, start, end),
  );
  if (flatness <= tolerance) {
    appendPoint(output, end, maxPoints);
    return;
  }
  if (depth >= MAX_CURVE_DEPTH) throw new Error("SVG arc flattening exceeded its safe precision limit.");
  const middleAngle = (startAngle + endAngle) / 2;
  flattenArc(arc, startAngle, middleAngle, tolerance, output, transformPoint, maxPoints, depth + 1);
  flattenArc(arc, middleAngle, endAngle, tolerance, output, transformPoint, maxPoints, depth + 1);
}

export function flattenSvgPath(pathData, options = {}) {
  const { tolerance, maxPoints, transformPoint, closeOpen } = normalizeFlattenOptions(options);
  const commands = svgPathParser.makeAbsolute(svgPathParser(String(pathData ?? "")));
  if (commands.length > maxPoints) throw new Error("SVG path contains too many commands to process safely.");
  const rings = [];
  let ring = null;
  let start = null;
  let current = null;
  let previousCode = "";
  let previousCubicControl = null;
  let previousQuadraticControl = null;
  let pointCount = 0;

  const finishRing = (explicitlyClosed) => {
    if (!ring) return;
    if ((explicitlyClosed || closeOpen) && ring.length > 1 && samePoint(ring[0], ring.at(-1))) ring.pop();
    if ((explicitlyClosed || closeOpen) && ring.length >= 3) {
      pointCount += ring.length;
      if (pointCount > maxPoints) throw new Error("SVG path is too complex to process safely.");
      rings.push(ring);
    }
    ring = null;
    start = null;
  };
  const appendMapped = (point) => appendPoint(ring, mapFinitePoint(point, transformPoint), maxPoints - pointCount);
  const appendCubic = (control1, control2, end) => {
    flattenCubic(
      mapFinitePoint(current, transformPoint),
      mapFinitePoint(control1, transformPoint),
      mapFinitePoint(control2, transformPoint),
      mapFinitePoint(end, transformPoint),
      tolerance,
      ring,
      maxPoints - pointCount,
    );
  };

  for (const command of commands) {
    const code = command.code;
    if (code === "M") {
      finishRing(false);
      current = { x: command.x, y: command.y };
      start = { ...current };
      ring = [mapFinitePoint(current, transformPoint)];
      previousCubicControl = null;
      previousQuadraticControl = null;
      previousCode = code;
      continue;
    }
    if (!ring || !current) throw new Error("SVG path must start with a move command.");
    if (code === "Z") {
      current = { ...start };
      finishRing(true);
      previousCubicControl = null;
      previousQuadraticControl = null;
      previousCode = code;
      continue;
    }

    const end = code === "H"
      ? { x: command.x, y: current.y }
      : code === "V"
        ? { x: current.x, y: command.y }
        : { x: command.x, y: command.y };

    if (code === "C") {
      const control1 = { x: command.x1, y: command.y1 };
      const control2 = { x: command.x2, y: command.y2 };
      appendCubic(control1, control2, end);
      previousCubicControl = control2;
      previousQuadraticControl = null;
    } else if (code === "S") {
      const control1 = ["C", "S"].includes(previousCode) && previousCubicControl
        ? { x: 2 * current.x - previousCubicControl.x, y: 2 * current.y - previousCubicControl.y }
        : { ...current };
      const control2 = { x: command.x2, y: command.y2 };
      appendCubic(control1, control2, end);
      previousCubicControl = control2;
      previousQuadraticControl = null;
    } else if (code === "Q") {
      const control = { x: command.x1, y: command.y1 };
      appendCubic(
        { x: current.x + (control.x - current.x) * 2 / 3, y: current.y + (control.y - current.y) * 2 / 3 },
        { x: end.x + (control.x - end.x) * 2 / 3, y: end.y + (control.y - end.y) * 2 / 3 },
        end,
      );
      previousQuadraticControl = control;
      previousCubicControl = null;
    } else if (code === "T") {
      const control = ["Q", "T"].includes(previousCode) && previousQuadraticControl
        ? { x: 2 * current.x - previousQuadraticControl.x, y: 2 * current.y - previousQuadraticControl.y }
        : { ...current };
      appendCubic(
        { x: current.x + (control.x - current.x) * 2 / 3, y: current.y + (control.y - current.y) * 2 / 3 },
        { x: end.x + (control.x - end.x) * 2 / 3, y: end.y + (control.y - end.y) * 2 / 3 },
        end,
      );
      previousQuadraticControl = control;
      previousCubicControl = null;
    } else if (code === "A") {
      const arc = arcParameters(current, end, command);
      if (arc) flattenArc(arc, arc.startAngle, arc.startAngle + arc.delta, tolerance, ring, transformPoint, maxPoints - pointCount);
      else if (!samePoint(current, end)) appendMapped(end);
      previousCubicControl = null;
      previousQuadraticControl = null;
    } else {
      appendMapped(end);
      previousCubicControl = null;
      previousQuadraticControl = null;
    }
    current = end;
    previousCode = code;
  }
  finishRing(false);
  return rings;
}

export function ellipseVectorPath(cx = 50, cy = 50, rx = 49, ry = 49) {
  const handle = 0.5522847498307936;
  return [{
    closed: true,
    nodes: [
      { x: cx + rx, y: cy, in: { x: 0, y: -handle * ry }, out: { x: 0, y: handle * ry } },
      { x: cx, y: cy + ry, in: { x: handle * rx, y: 0 }, out: { x: -handle * rx, y: 0 } },
      { x: cx - rx, y: cy, in: { x: 0, y: handle * ry }, out: { x: 0, y: -handle * ry } },
      { x: cx, y: cy - ry, in: { x: -handle * rx, y: 0 }, out: { x: handle * rx, y: 0 } },
    ],
  }];
}

function signedRingArea(ring) {
  return ring.reduce((sum, point, index) => {
    const next = ring[(index + 1) % ring.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

function normalizeRing(ring) {
  if (!Array.isArray(ring)) throw new Error("Boolean contours must be point arrays.");
  const points = [];
  for (const point of ring) {
    const x = Array.isArray(point) ? point[0] : point?.x;
    const y = Array.isArray(point) ? point[1] : point?.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Boolean geometry contains a non-finite coordinate.");
    const next = { x, y };
    if (!points.length || !samePoint(points.at(-1), next)) points.push(next);
  }
  if (points.length > 1 && samePoint(points[0], points.at(-1))) points.pop();
  const distinct = new Set(points.map((point) => `${point.x},${point.y}`));
  if (distinct.size < 3 || Math.abs(signedRingArea(points)) <= 1e-12) return null;
  return [...points, { ...points[0] }];
}

export function ringsToMultiPolygon(rings, fillRule = "evenodd") {
  if (!Array.isArray(rings)) throw new Error("Boolean contours must be an array.");
  if (!["evenodd", "nonzero"].includes(fillRule)) throw new Error("Boolean fill rule must be evenodd or nonzero.");
  const cleaned = rings.map(normalizeRing).filter(Boolean);
  if (!cleaned.length) return [];
  if (cleaned.length > 200 || cleaned.reduce((sum, ring) => sum + ring.length, 0) > MAX_FLATTENED_POINTS) {
    throw new Error("The compound path is too complex to process safely.");
  }
  if (cleaned.length === 1) return [[cleaned[0].map(({ x, y }) => [x, y])]];

  try {
    const ringGeometries = cleaned.map((ring) => [[ring.map(({ x, y }) => [x, y])]]);
    const domain = polygonClipping.union(...ringGeometries);
    let regions = [{ geometry: domain, winding: 0 }];
    for (let index = 0; index < ringGeometries.length; index += 1) {
      const nextRegions = [];
      const ringGeometry = ringGeometries[index];
      const contribution = fillRule === "evenodd" ? 1 : Math.sign(signedRingArea(cleaned[index]));
      for (const region of regions) {
        const inside = polygonClipping.intersection(region.geometry, ringGeometry);
        const outside = polygonClipping.difference(region.geometry, ringGeometry);
        if (outside.length) nextRegions.push({ geometry: outside, winding: region.winding });
        if (inside.length) nextRegions.push({ geometry: inside, winding: region.winding + contribution });
      }
      if (nextRegions.length > MAX_FILL_REGIONS) throw new Error("Compound paths create too many overlapping regions.");
      regions = nextRegions;
    }
    const filled = regions
      .filter(({ winding }) => fillRule === "evenodd" ? Math.abs(winding) % 2 === 1 : winding !== 0)
      .map(({ geometry }) => geometry);
    return filled.length ? polygonClipping.union(...filled) : [];
  } catch (error) {
    throw new Error(`Vector contours could not be interpreted: ${error.message || "invalid closed paths"}`);
  }
}

export function vectorPathsToMultiPolygon(paths, options = {}) {
  const closedPaths = paths.filter((path) => path?.closed && Array.isArray(path.nodes) && path.nodes.length >= 3);
  if (!closedPaths.length) return [];
  const rings = flattenVectorPath(closedPaths, options);
  const tagged = closedPaths.map((path) => Number.isInteger(path.polygonIndex));
  if (tagged.some(Boolean) && !tagged.every(Boolean)) {
    throw new Error("Compound vector metadata is incomplete.");
  }
  if (!tagged.every(Boolean)) return ringsToMultiPolygon(rings, options.fillRule ?? "evenodd");

  const indices = [...new Set(closedPaths.map((path) => path.polygonIndex))].sort((a, b) => a - b);
  return indices.map((polygonIndex) => {
    const pathsForPolygon = closedPaths
      .map((path, index) => ({ path, ring: rings[index] }))
      .filter(({ path }) => path.polygonIndex === polygonIndex);
    const outer = pathsForPolygon.find(({ path }) => !path.hole);
    if (!outer) throw new Error("A compound vector hole has no outer contour.");
    const outerRing = normalizeRing(outer.ring);
    if (!outerRing) throw new Error("A compound vector has an invalid outer contour.");
    const holeRings = pathsForPolygon
      .filter(({ path }) => path.hole)
      .map(({ ring }) => normalizeRing(ring));
    if (holeRings.some((ring) => !ring)) throw new Error("A compound vector has an invalid hole contour.");
    return [
      outerRing.map(({ x, y }) => [x, y]),
      ...holeRings.map((ring) => ring.map(({ x, y }) => [x, y])),
    ];
  });
}

function normalizeBooleanGeometry(geometry) {
  if (!Array.isArray(geometry) || !geometry.length) throw new Error("Each Boolean input must contain closed polygon geometry.");
  let pointCount = 0;
  return geometry.map((polygon) => {
    if (!Array.isArray(polygon) || !polygon.length) throw new Error("Boolean polygons must contain an outer contour.");
    return polygon.map((ring) => {
      const normalized = normalizeRing(ring);
      if (!normalized) throw new Error("Boolean contours must enclose a measurable area.");
      pointCount += normalized.length;
      if (pointCount > MAX_FLATTENED_POINTS) throw new Error("Boolean geometry is too complex to process safely.");
      return normalized.map(({ x, y }) => [x, y]);
    });
  });
}

export function applyBooleanGeometry(operation, geometries) {
  if (!["union", "difference", "intersection"].includes(operation)) {
    throw new Error("Choose Weld, Trim, or Intersect before running a vector operation.");
  }
  if (geometries.length < 2 || geometries.some((geometry) => !Array.isArray(geometry) || !geometry.length)) {
    throw new Error("Select at least two closed vector shapes for this operation.");
  }

  const normalized = geometries.map(normalizeBooleanGeometry);
  let result;
  try {
    if (operation === "union") result = polygonClipping.union(...normalized);
    if (operation === "difference") result = polygonClipping.difference(normalized[0], ...normalized.slice(1));
    if (operation === "intersection") result = normalized.slice(1).reduce(
      (current, geometry) => polygonClipping.intersection(current, geometry),
      normalized[0],
    );
  } catch (error) {
    throw new Error(`Vector geometry could not be combined: ${error.message || "invalid path data"}`);
  }
  if (!result?.length) throw new Error("The selected shapes do not produce a non-empty result.");
  return result;
}

export function createBooleanVector(operation, geometries, style = {}) {
  const result = applyBooleanGeometry(operation, geometries);
  return geometryToCustomVector(result, style);
}

export async function createCurveBooleanVector(pathSets, style = {}) {
  if (!Array.isArray(pathSets) || pathSets.length < 2) {
    throw new Error("Weld needs at least two closed vector shapes.");
  }

  const paperModule = await import("paper/dist/paper-core.js");
  const paper = paperModule.default ?? paperModule;
  const scope = new paper.PaperScope();
  scope.setup(new scope.Size(1, 1));
  scope.settings.insertItems = false;

  try {
    const items = pathSets.map(({ pathData, matrix = [1, 0, 0, 1, 0, 0], fillRule = "nonzero" }) => {
      if (typeof pathData !== "string" || !pathData.trim() || pathData.length > 5_000_000) {
        throw new Error("Weld received an empty or oversized vector path.");
      }
      if (!Array.isArray(matrix) || matrix.length !== 6 || !matrix.every(Number.isFinite)) {
        throw new Error("Weld received an invalid object transform.");
      }
      if (!["evenodd", "nonzero"].includes(fillRule)) throw new Error("Weld received an invalid fill rule.");
      const item = new scope.CompoundPath(pathData);
      item.fillRule = fillRule;
      item.transform(new scope.Matrix(...matrix));
      return item;
    });
    const result = items[0].unite(items.slice(1), { insert: false });
    const paths = [];
    const collectPaths = (item) => {
      if (item.className === "Path") {
        if (item.closed && item.segments.length >= 3) paths.push(item);
        return;
      }
      (item.children ?? []).forEach(collectPaths);
    };
    collectPaths(result);
    const segmentCount = paths.reduce((count, path) => count + path.segments.length, 0);
    const bounds = result.bounds;
    if (!paths.length || segmentCount > MAX_FLATTENED_POINTS
      || !Number.isFinite(bounds?.width) || !Number.isFinite(bounds?.height)
      || bounds.width <= 0 || bounds.height <= 0) {
      throw new Error("Weld did not produce measurable closed vector geometry.");
    }

    return curvePathsToCustomVector(paths, bounds, style);
  } catch (error) {
    throw new Error(`Curve-preserving Weld failed: ${error.message || "invalid vector geometry"}`);
  } finally {
    scope.remove();
  }
}

export function createVectorFromGeometry(geometry, style = {}) {
  if (!Array.isArray(geometry) || !geometry.length) throw new Error("A non-empty closed vector geometry is required.");
  return geometryToCustomVector(geometry, style);
}

export function convertPrimitiveToCurves(object) {
  if (!object || !["rectangle", "ellipse", "polygon"].includes(object.shape)) {
    throw new Error("Convert to Curves supports rectangle, ellipse, and polygon objects.");
  }
  let nodes;
  if (object.shape === "rectangle") {
    nodes = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => cornerNode(x, y));
  } else if (object.shape === "ellipse") {
    const handle = 100 * 0.5522847498 / 2;
    nodes = [
      { ...cornerNode(50, 0), type: "smooth", in: { x: -handle, y: 0 }, out: { x: handle, y: 0 } },
      { ...cornerNode(100, 50), type: "smooth", in: { x: 0, y: -handle }, out: { x: 0, y: handle } },
      { ...cornerNode(50, 100), type: "smooth", in: { x: handle, y: 0 }, out: { x: -handle, y: 0 } },
      { ...cornerNode(0, 50), type: "smooth", in: { x: 0, y: handle }, out: { x: 0, y: -handle } },
    ];
  } else {
    const sides = Math.max(3, Math.min(32, Math.round(Number(object.sides) || 6)));
    nodes = regularPolygonPoints(sides).map((point) => cornerNode(point.x, point.y));
  }
  return {
    ...object,
    shape: "custom",
    paths: [{ closed: true, nodes }],
    fillRule: "nonzero",
    convertedFrom: object.shape,
  };
}

function cornerNode(x, y) {
  return { x, y, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } };
}

export function cubicPointAt(start, control1, control2, end, t) {
  const u = 1 - t;
  return {
    x: u * u * u * start.x + 3 * u * u * t * control1.x + 3 * u * t * t * control2.x + t * t * t * end.x,
    y: u * u * u * start.y + 3 * u * u * t * control1.y + 3 * u * t * t * control2.y + t * t * t * end.y,
  };
}

export function pathSegmentControlPoints(first, second) {
  return {
    start: { x: first.x, y: first.y },
    control1: { x: first.x + (first.out?.x ?? 0), y: first.y + (first.out?.y ?? 0) },
    control2: { x: second.x + (second.in?.x ?? 0), y: second.y + (second.in?.y ?? 0) },
    end: { x: second.x, y: second.y },
  };
}

export function insertNodeAtT(nodes, segmentIndex, t) {
  if (!Array.isArray(nodes) || nodes.length < 2) throw new Error("A path needs at least two nodes to insert a node.");
  const clampedT = Math.max(0.001, Math.min(0.999, Number(t)));
  if (!Number.isFinite(clampedT)) throw new Error("Insert position must be a finite number between 0 and 1.");
  const fromIndex = ((segmentIndex % nodes.length) + nodes.length) % nodes.length;
  const toIndex = (fromIndex + 1) % nodes.length;
  const first = nodes[fromIndex];
  const second = nodes[toIndex];
  const { start, control1, control2, end } = pathSegmentControlPoints(first, second);
  const p01 = { x: start.x + (control1.x - start.x) * clampedT, y: start.y + (control1.y - start.y) * clampedT };
  const p12 = { x: control1.x + (control2.x - control1.x) * clampedT, y: control1.y + (control2.y - control1.y) * clampedT };
  const p23 = { x: control2.x + (end.x - control2.x) * clampedT, y: control2.y + (end.y - control2.y) * clampedT };
  const p012 = { x: p01.x + (p12.x - p01.x) * clampedT, y: p01.y + (p12.y - p01.y) * clampedT };
  const p123 = { x: p12.x + (p23.x - p12.x) * clampedT, y: p12.y + (p23.y - p12.y) * clampedT };
  const point = { x: p012.x + (p123.x - p012.x) * clampedT, y: p012.y + (p123.y - p012.y) * clampedT };
  const curved = Boolean(first.out?.x || first.out?.y || second.in?.x || second.in?.y);
  const inserted = {
    x: point.x, y: point.y,
    type: curved ? "smooth" : "corner",
    in: { x: p012.x - point.x, y: p012.y - point.y },
    out: { x: p123.x - point.x, y: p123.y - point.y },
  };
  const next = [...nodes];
  next[fromIndex] = { ...first, out: { x: p01.x - start.x, y: p01.y - start.y } };
  next[toIndex] = { ...second, in: { x: p23.x - end.x, y: p23.y - end.y } };
  next.splice(fromIndex + 1, 0, inserted);
  return { nodes: next, index: fromIndex + 1, point };
}

export function findNearestPathSegment(paths, x, y) {
  if (!Array.isArray(paths) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  let best = null;
  paths.forEach((path, pathIndex) => {
    const nodes = path?.nodes ?? [];
    if (nodes.length < 2) return;
    const segmentCount = path.closed ? nodes.length : nodes.length - 1;
    for (let segmentIndex = 0; segmentIndex < segmentCount; segmentIndex += 1) {
      const first = nodes[segmentIndex];
      const second = nodes[(segmentIndex + 1) % nodes.length];
      const controls = pathSegmentControlPoints(first, second);
      const distanceAt = (t) => {
        const point = cubicPointAt(controls.start, controls.control1, controls.control2, controls.end, t);
        return { point, distance: Math.hypot(point.x - x, point.y - y) };
      };
      let bestT = 0;
      let bestDistance = Infinity;
      const samples = 24;
      for (let step = 0; step <= samples; step += 1) {
        const { distance } = distanceAt(step / samples);
        if (distance < bestDistance) { bestDistance = distance; bestT = step / samples; }
      }
      let low = Math.max(0, bestT - 1 / samples);
      let high = Math.min(1, bestT + 1 / samples);
      for (let iteration = 0; iteration < 40; iteration += 1) {
        const m1 = low + (high - low) / 3;
        const m2 = high - (high - low) / 3;
        if (distanceAt(m1).distance < distanceAt(m2).distance) high = m2;
        else low = m1;
      }
      const refinedT = (low + high) / 2;
      const { point, distance } = distanceAt(refinedT);
      if (!best || distance < best.distance) best = { pathIndex, segmentIndex, t: refinedT, point, distance };
    }
  });
  return best;
}

export function regularPolygonPoints(sides, radius = 50, center = 50) {
  const count = Math.max(3, Math.min(32, Math.round(Number(sides) || 6)));
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
    return { x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius };
  });
}

export function deformVectorPaths(paths, envelope) {
  if (!Array.isArray(envelope) || envelope.length !== 4 || envelope.some((point) => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) {
    throw new Error("An envelope needs four finite corner points.");
  }
  const mapPoint = ({ x, y }) => {
    const u = x / 100;
    const v = y / 100;
    const [tl, tr, br, bl] = envelope;
    return {
      x: (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x + u * v * br.x + (1 - u) * v * bl.x,
      y: (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y + u * v * br.y + (1 - u) * v * bl.y,
    };
  };
  return paths.map((path) => ({
    ...path,
    nodes: path.nodes.map((node) => {
      const anchor = mapPoint(node);
      const incoming = mapPoint({ x: node.x + (node.in?.x ?? 0), y: node.y + (node.in?.y ?? 0) });
      const outgoing = mapPoint({ x: node.x + (node.out?.x ?? 0), y: node.y + (node.out?.y ?? 0) });
      return {
        ...node,
        ...anchor,
        in: { x: incoming.x - anchor.x, y: incoming.y - anchor.y },
        out: { x: outgoing.x - anchor.x, y: outgoing.y - anchor.y },
      };
    }),
  }));
}

function accelerationProgress(t, acceleration = 0) {
  const value = Math.max(-100, Math.min(100, Number(acceleration) || 0));
  if (!value) return t;
  const exponent = 2 ** (-value / 50);
  return (t ** exponent) / ((t ** exponent) + ((1 - t) ** exponent));
}

function interpolateBlendColor(from, to, t, progression = "direct") {
  if (progression === "direct") return interpolateHexColor(from, to, t);
  const hexToHsl = (hex) => {
    const value = String(hex).replace("#", "");
    const rgb = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255);
    const max = Math.max(...rgb); const min = Math.min(...rgb); const delta = max - min;
    let h = 0; const l = (max + min) / 2; let s = 0;
    if (delta) {
      s = delta / (1 - Math.abs(2 * l - 1));
      if (max === rgb[0]) h = ((rgb[1] - rgb[2]) / delta) % 6;
      else if (max === rgb[1]) h = (rgb[2] - rgb[0]) / delta + 2;
      else h = (rgb[0] - rgb[1]) / delta + 4;
      h = (h * 60 + 360) % 360;
    }
    return [h, s, l];
  };
  const hslToHex = (h, s, l) => {
    const c = (1 - Math.abs(2 * l - 1)) * s; const x = c * (1 - Math.abs((h / 60) % 2 - 1)); const m = l - c / 2;
    const rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return `#${rgb.map((part) => Math.round((part + m) * 255).toString(16).padStart(2, "0")).join("")}`;
  };
  const [fromHue, fromSat, fromLight] = hexToHsl(from);
  const [toHue, toSat, toLight] = hexToHsl(to);
  let hueDelta = ((toHue - fromHue + 540) % 360) - 180;
  if (progression === "clockwise") hueDelta = (toHue - fromHue + 360) % 360;
  if (progression === "counterclockwise") hueDelta = -((fromHue - toHue + 360) % 360);
  return hslToHex((fromHue + hueDelta * t + 360) % 360, fromSat + (toSat - fromSat) * t, fromLight + (toLight - fromLight) * t);
}

export function createBlendVectors(from, to, steps, options = {}) {
  const count = Math.round(Number(steps));
  if (!Number.isInteger(count) || count < 1 || count > 64) throw new Error("Blend steps must be between 1 and 64.");
  if (!from?.paths?.length || !to?.paths?.length || from.paths.length !== to.paths.length) {
    throw new Error("Blend requires two editable vectors with matching contour counts.");
  }
  if (Boolean(from.flipHorizontal) !== Boolean(to.flipHorizontal) || Boolean(from.flipVertical) !== Boolean(to.flipVertical)) {
    throw new Error("Blend sources must use matching flip settings.");
  }
  const topologyMatches = from.paths.every((path, index) => path.closed === to.paths[index].closed && path.nodes.length === to.paths[index].nodes.length);
  if (!topologyMatches) throw new Error("Blend sources need matching node counts and open/closed contours.");
  if (Number(options.nodeOffset) !== 0 && from.paths.some((path) => !path.closed)) {
    throw new Error("Node mapping by offset is only available for closed contours. Reset the node map to 0 for open paths.");
  }
  return Array.from({ length: count }, (_, index) => {
    const rawT = (index + 1) / (count + 1);
    const t = accelerationProgress(rawT, options.objectAcceleration);
    const colorT = accelerationProgress(rawT, options.colorAcceleration);
    const mix = (a, b) => a + (b - a) * t;
    return {
      ...from,
      x: mix(from.x, to.x),
      y: mix(from.y, to.y),
      width: mix(from.width, to.width),
      height: mix(from.height, to.height),
      rotation: (from.rotation ?? 0) + ((((to.rotation ?? 0) - (from.rotation ?? 0) + 540) % 360) - 180) * t,
      color: interpolateBlendColor(from.color ?? "#d5ad62", to.color ?? from.color ?? "#d5ad62", colorT, options.colorProgression),
      strokeColor: interpolateBlendColor(from.strokeColor ?? from.color ?? "#17352c", to.strokeColor ?? to.color ?? "#17352c", colorT, options.colorProgression),
      strokeWidth: mix(from.strokeWidth ?? 1, to.strokeWidth ?? 1),
      fillOpacity: mix(from.fillOpacity ?? 100, to.fillOpacity ?? 100),
      strokeOpacity: mix(from.strokeOpacity ?? 100, to.strokeOpacity ?? 100),
      opacity: mix(from.opacity ?? 100, to.opacity ?? 100),
      paths: from.paths.map((path, pathIndex) => ({
        ...path,
        nodes: path.nodes.map((node, nodeIndex) => {
          const nodes = to.paths[pathIndex].nodes;
          const offset = Number.isInteger(options.nodeOffset) ? options.nodeOffset : 0;
          const other = nodes[((nodeIndex + offset) % nodes.length + nodes.length) % nodes.length];
          return {
            ...node,
            x: mix(node.x, other.x),
            y: mix(node.y, other.y),
            in: { x: mix(node.in?.x ?? 0, other.in?.x ?? 0), y: mix(node.in?.y ?? 0, other.in?.y ?? 0) },
            out: { x: mix(node.out?.x ?? 0, other.out?.x ?? 0), y: mix(node.out?.y ?? 0, other.out?.y ?? 0) },
          };
        }),
      })),
    };
  });
}

// Repositions a straight-line blend so every neighbouring pair has the same
// projected edge gap along the line joining the endpoint centres. Width and
// height are converted to document pixels before accounting for rotation.
export function applyEqualBlendGaps(blends, from, to, pageSize = {}) {
  if (!Array.isArray(blends) || !blends.length) return [];
  const scaleX = Number(pageSize.width) > 0 ? Number(pageSize.width) / 100 : 1;
  const scaleY = Number(pageSize.height) > 0 ? Number(pageSize.height) / 100 : 1;
  const sourceCenter = { x: from.x * scaleX, y: from.y * scaleY };
  const targetCenter = { x: to.x * scaleX, y: to.y * scaleY };
  const dx = targetCenter.x - sourceCenter.x;
  const dy = targetCenter.y - sourceCenter.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-9) throw new Error("Equal visual gaps need separated blend endpoints.");
  const ux = dx / distance;
  const uy = dy / distance;
  const projectedWidth = (object) => {
    const angle = (Number(object.rotation) || 0) * Math.PI / 180;
    const width = Math.abs(Number(object.width) || 0) * scaleX;
    const height = Math.abs(Number(object.height) || 0) * scaleY;
    return Math.abs(Math.cos(angle) * ux + Math.sin(angle) * uy) * width
      + Math.abs(-Math.sin(angle) * ux + Math.cos(angle) * uy) * height;
  };
  const all = [from, ...blends, to];
  const widths = all.map(projectedWidth);
  const gap = (distance - widths.reduce((sum, width) => sum + width, 0) / 2
    - widths.slice(1, -1).reduce((sum, width) => sum + width / 2, 0)) / (all.length - 1);
  if (gap < -1e-7) throw new Error("Equal visual gaps cannot fit these objects between the blend endpoints.");
  const safeGap = Math.max(0, gap);
  let centerDistance = widths[0] / 2 + safeGap + widths[1] / 2;
  return blends.map((object, index) => {
    const next = { ...object };
    const centerX = sourceCenter.x + ux * centerDistance;
    const centerY = sourceCenter.y + uy * centerDistance;
    next.x = centerX / scaleX;
    next.y = centerY / scaleY;
    centerDistance += widths[index + 1] / 2 + safeGap + widths[index + 2] / 2;
    return next;
  });
}

export function offsetPolygonGeometry(geometry, distance) {
  const offset = Number(distance);
  if (!Array.isArray(geometry) || !geometry.length || !Number.isFinite(offset) || offset === 0) {
    throw new Error("Contour needs closed vector geometry and a non-zero distance.");
  }

  const offsetRing = (closedRing, offsetDist) => {
    const ring = closedRing.slice(0, -1);
    if (ring.length < 3) return null;
    const lines = ring.map((point, index) => {
      const next = ring[(index + 1) % ring.length];
      const dx = next[0] - point[0];
      const dy = next[1] - point[1];
      const length = Math.hypot(dx, dy);
      if (length < 1e-8) return null;
      const nx = dy / length * offsetDist;
      const ny = -dx / length * offsetDist;
      return { a: [point[0] + nx, point[1] + ny], d: [dx, dy] };
    });
    if (lines.some((line) => !line)) return null;

    const points = ring.map((_, index) => {
      const previous = lines[(index - 1 + lines.length) % lines.length];
      const current = lines[index];
      const cross = previous.d[0] * current.d[1] - previous.d[1] * current.d[0];
      if (Math.abs(cross) < 1e-8) return current.a;
      const deltaX = current.a[0] - previous.a[0];
      const deltaY = current.a[1] - previous.a[1];
      const t = (deltaX * current.d[1] - deltaY * current.d[0]) / cross;
      const miterX = previous.a[0] + previous.d[0] * t;
      const miterY = previous.a[1] + previous.d[1] * t;
      const vertexX = ring[index][0];
      const vertexY = ring[index][1];
      const miterLength = Math.hypot(miterX - vertexX, miterY - vertexY);
      const maxMiter = Math.abs(offsetDist) * 4;
      if (miterLength > maxMiter) {
        return [(previous.a[0] + current.a[0]) / 2, (previous.a[1] + current.a[1]) / 2];
      }
      return [miterX, miterY];
    });

    const hasArea = points.length >= 3 && points.some((p, i) => {
      const q = points[(i + 1) % points.length];
      return p[0] * q[1] - q[0] * p[1] !== 0;
    });
    if (!hasArea) return null;
    return [...points, [...points[0]]];
  };

  const attemptOffset = (offsetDist) => {
    const results = geometry.map((polygon) =>
      polygon.map((ring) => offsetRing(ring, offsetDist)).filter(Boolean)
    ).filter((polygon) => polygon.length > 0);
    if (results.length === 0) return null;
    return results;
  };

  let offsetDist = offset;
  let result = attemptOffset(offsetDist);
  const maxAttempts = 8;
  let attempt = 0;
  while (!result && attempt < maxAttempts && Math.abs(offsetDist) > 0.5) {
    offsetDist = offsetDist * 0.6;
    result = attemptOffset(offsetDist);
    attempt += 1;
  }

  if (!result) {
    throw new Error("That contour distance collapses or reverses part of the selected shape.");
  }
  return result;
}

export function splitGeometryByLine(geometry, start, end, width, height) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  if (Math.hypot(dx, dy) < 1e-6) throw new Error("Draw a longer knife line to split a shape.");
  const clipSide = (sign) => {
    const corners = [[0, 0], [width, 0], [width, height], [0, height]];
    const signedDistance = ([x, y]) => ((x - start[0]) * dy - (y - start[1]) * dx) * sign;
    const output = [];
    for (let index = 0; index < corners.length; index += 1) {
      const current = corners[index];
      const next = corners[(index + 1) % corners.length];
      const currentDistance = signedDistance(current);
      const nextDistance = signedDistance(next);
      const currentInside = currentDistance >= -1e-7;
      const nextInside = nextDistance >= -1e-7;
      if (currentInside) output.push(current);
      if (currentInside !== nextInside) {
        const t = currentDistance / (currentDistance - nextDistance);
        output.push([current[0] + (next[0] - current[0]) * t, current[1] + (next[1] - current[1]) * t]);
      }
    }
    if (output.length < 3) return [];
    return [[ [...output, [...output[0]]] ]];
  };
  const sides = [clipSide(1), clipSide(-1)].filter(Boolean);
  const results = sides.map((clip) => {
    try { return applyBooleanGeometry("intersection", [geometry, clip]); } catch { return []; }
  }).filter((result) => result.length);
  if (results.length !== 2) throw new Error("The knife line must cross the selected closed vector to create two pieces.");
  return results;
}

export function createCompoundVector(geometries, style = {}) {
  if (!Array.isArray(geometries) || geometries.length < 2
    || geometries.some((geometry) => !Array.isArray(geometry) || !geometry.length)) {
    throw new Error("Combine needs at least two closed vector shapes.");
  }
  return geometryToCustomVector(geometries.flat(), { ...style, fillRule: "nonzero" });
}

export function breakApartVector(geometry, style = {}) {
  if (!Array.isArray(geometry) || !geometry.length || geometry.some((polygon) => !Array.isArray(polygon) || !polygon.length)) {
    throw new Error("Break Apart needs a compound vector with closed components.");
  }
  if (geometry.length < 2) throw new Error("This vector has no separate components to break apart.");
  return geometry.map((polygon) => geometryToCustomVector([polygon], style));
}

function geometryToCustomVector(result, style = {}) {
  if (!Array.isArray(result) || !result.length) throw new Error("The vector operation produced no geometry.");
  const rings = result.flatMap((polygon, polygonIndex) => polygon.map((ring, ringIndex) => ({
    polygonIndex,
    hole: ringIndex > 0,
    points: ring.slice(0, -1).map(([x, y]) => ({ x, y })),
  })));
  const coordinates = rings.flatMap((ring) => ring.points);
  const minX = Math.min(...coordinates.map((point) => point.x));
  const maxX = Math.max(...coordinates.map((point) => point.x));
  const minY = Math.min(...coordinates.map((point) => point.y));
  const maxY = Math.max(...coordinates.map((point) => point.y));
  const geometryWidth = maxX - minX;
  const geometryHeight = maxY - minY;
  const canvasWidth = style.canvasWidth ?? 100;
  const canvasHeight = style.canvasHeight ?? 100;
  const width = geometryWidth / canvasWidth * 100;
  const height = geometryHeight / canvasHeight * 100;
  if (!(geometryWidth > 0) || !(geometryHeight > 0)) throw new Error("The result has no measurable area.");

  return {
    type: "shape",
    shape: "custom",
    x: (minX + maxX) / 2 / canvasWidth * 100,
    y: (minY + maxY) / 2 / canvasHeight * 100,
    width,
    height,
    color: style.color ?? "#d5ad62",
    fillEnabled: style.fillEnabled !== false,
    strokeEnabled: Boolean(style.strokeEnabled),
    strokeColor: style.strokeColor ?? style.color ?? "#d5ad62",
    strokeWidth: style.strokeWidth ?? 1,
    fillOpacity: style.fillOpacity ?? 100,
    strokeOpacity: style.strokeOpacity ?? 100,
    strokeLineJoin: style.strokeLineJoin ?? "sharp",
    strokeLineCap: style.strokeLineCap,
    opacity: style.opacity ?? 100,
    transparencyMask: style.transparencyMask,
    transparencyMasks: style.transparencyMasks,
    fillRule: style.fillRule ?? "evenodd",
    paths: rings.map((ring) => ({
      closed: true,
      polygonIndex: ring.polygonIndex,
      hole: ring.hole,
      nodes: ring.points.map((point) => ({
        x: ((point.x - minX) / geometryWidth) * 100,
        y: ((point.y - minY) / geometryHeight) * 100,
        type: "corner",
        in: { x: 0, y: 0 },
        out: { x: 0, y: 0 },
      })),
    })),
  };
}

function curvePathsToCustomVector(paths, bounds, style = {}) {
  const canvasWidth = style.canvasWidth ?? 100;
  const canvasHeight = style.canvasHeight ?? 100;
  if (!(canvasWidth > 0) || !(canvasHeight > 0)) throw new Error("Weld needs positive document dimensions.");
  const nodes = paths.flatMap((path) => path.segments.map((segment) => ({
    x: segment.point.x,
    y: segment.point.y,
    in: segment.handleIn,
    out: segment.handleOut,
  })));
  if (nodes.some((node) => ![node.x, node.y, node.in.x, node.in.y, node.out.x, node.out.y].every(Number.isFinite))) {
    throw new Error("Weld produced a non-finite curve coordinate.");
  }
  return {
    type: "shape",
    shape: "custom",
    x: bounds.center.x / canvasWidth * 100,
    y: bounds.center.y / canvasHeight * 100,
    width: bounds.width / canvasWidth * 100,
    height: bounds.height / canvasHeight * 100,
    color: style.color ?? "#d5ad62",
    fillEnabled: style.fillEnabled !== false,
    strokeEnabled: Boolean(style.strokeEnabled),
    strokeColor: style.strokeColor ?? style.color ?? "#d5ad62",
    strokeWidth: style.strokeWidth ?? 1,
    fillOpacity: style.fillOpacity ?? 100,
    strokeOpacity: style.strokeOpacity ?? 100,
    strokeLineJoin: style.strokeLineJoin ?? "sharp",
    strokeLineCap: style.strokeLineCap,
    opacity: style.opacity ?? 100,
    transparencyMask: style.transparencyMask,
    transparencyMasks: style.transparencyMasks,
    fillRule: "evenodd",
    paths: paths.map((path) => ({
      closed: true,
      nodes: path.segments.map((segment) => ({
        x: (segment.point.x - bounds.left) / bounds.width * 100,
        y: (segment.point.y - bounds.top) / bounds.height * 100,
        in: {
          x: segment.handleIn.x / bounds.width * 100,
          y: segment.handleIn.y / bounds.height * 100,
        },
        out: {
          x: segment.handleOut.x / bounds.width * 100,
          y: segment.handleOut.y / bounds.height * 100,
        },
        type: segment.hasHandles() ? "smooth" : "corner",
      })),
    })),
  };
}

export function pathToSvg(paths) {
  return paths.map((path) => {
    if (!path.nodes.length) return "";
    const [first, ...rest] = path.nodes;
    let data = `M ${first.x} ${first.y}`;
    let previous = first;
    for (const node of rest) {
      if (previous.out?.x || previous.out?.y || node.in?.x || node.in?.y) {
        data += ` C ${previous.x + (previous.out?.x ?? 0)} ${previous.y + (previous.out?.y ?? 0)} ${node.x + (node.in?.x ?? 0)} ${node.y + (node.in?.y ?? 0)} ${node.x} ${node.y}`;
      } else {
        data += ` L ${node.x} ${node.y}`;
      }
      previous = node;
    }
    if (path.closed && path.nodes.length > 1) {
      const node = first;
      if (previous.out?.x || previous.out?.y || node.in?.x || node.in?.y) {
        data += ` C ${previous.x + (previous.out?.x ?? 0)} ${previous.y + (previous.out?.y ?? 0)} ${node.x + (node.in?.x ?? 0)} ${node.y + (node.in?.y ?? 0)} ${node.x} ${node.y}`;
      }
      data += " Z";
    }
    return data;
  }).filter(Boolean).join(" ");
}

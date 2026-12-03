import assert from "node:assert/strict";
import test from "node:test";
import { createCurveBooleanVector, ellipseVectorPath, flattenSvgPath, pathToSvg } from "./vectorGeometry.js";

function documentMatrix(x, y, width, height, canvasWidth, canvasHeight) {
  const scaleX = width * canvasWidth / 10_000;
  const scaleY = height * canvasHeight / 10_000;
  return [
    scaleX,
    0,
    0,
    scaleY,
    x * canvasWidth / 100 - 50 * scaleX,
    y * canvasHeight / 100 - 50 * scaleY,
  ];
}

function sampleClosedCurve(nodes, sampleCount = 50) {
  const points = [];
  nodes.forEach((start, index) => {
    const end = nodes[(index + 1) % nodes.length];
    const control1 = { x: start.x + (start.out?.x ?? 0), y: start.y + (start.out?.y ?? 0) };
    const control2 = { x: end.x + (end.in?.x ?? 0), y: end.y + (end.in?.y ?? 0) };
    for (let sample = 0; sample < sampleCount; sample += 1) {
      const t = sample / sampleCount;
      const inverse = 1 - t;
      points.push({
        x: inverse ** 3 * start.x
          + 3 * inverse ** 2 * t * control1.x
          + 3 * inverse * t ** 2 * control2.x
          + t ** 3 * end.x,
        y: inverse ** 3 * start.y
          + 3 * inverse ** 2 * t * control1.y
          + 3 * inverse * t ** 2 * control2.y
          + t ** 3 * end.y,
      });
    }
  });
  return points;
}

test("ellipse path closure retains a smooth and accurate final quarter", () => {
  const center = { x: 50, y: 50 };
  const radius = { x: 49, y: 49 };
  const [path] = ellipseVectorPath(center.x, center.y, radius.x, radius.y);
  const samples = flattenSvgPath(pathToSvg([path]), { tolerance: 0.005 })[0];
  const maxRadialError = Math.max(...samples.map((point) => Math.abs(
    Math.hypot((point.x - center.x) / radius.x, (point.y - center.y) / radius.y) - 1,
  ) * Math.min(radius.x, radius.y)));

  assert.ok(path.nodes[0].in.y < 0, "the initial node needs an incoming curve handle for the closing segment");
  assert.ok(maxRadialError < 0.05, `ellipse path deviates ${maxRadialError} units from its radius`);
});

test("Weld keeps a primitive ellipse's exposed curve within subpixel document error", async () => {
  const canvasWidth = 794;
  const canvasHeight = 1123;
  const ellipse = { x: 50, y: 37, width: 25, height: 18 };
  const rectangle = { x: 50, y: 54, width: 40, height: 28 };
  const welded = await createCurveBooleanVector([
    {
      pathData: pathToSvg(ellipseVectorPath(50, 50, 49, 49)),
      matrix: documentMatrix(ellipse.x, ellipse.y, ellipse.width, ellipse.height, canvasWidth, canvasHeight),
    },
    {
      pathData: "M 0 0 H 100 V 100 H 0 Z",
      matrix: documentMatrix(rectangle.x, rectangle.y, rectangle.width, rectangle.height, canvasWidth, canvasHeight),
    },
  ], { canvasWidth, canvasHeight });
  const ellipseCenterX = ellipse.x * canvasWidth / 100;
  const ellipseCenterY = ellipse.y * canvasHeight / 100;
  const ellipseRadiusX = ellipse.width * canvasWidth / 100 * 0.49;
  const ellipseRadiusY = ellipse.height * canvasHeight / 100 * 0.49;
  const rectangleTop = (rectangle.y - rectangle.height / 2) * canvasHeight / 100;
  let exposedSamples = 0;
  let maxRadialError = 0;

  for (const path of welded.paths) {
    for (const point of sampleClosedCurve(path.nodes)) {
      const x = welded.x * canvasWidth / 100
        + (point.x / 100 - 0.5) * welded.width * canvasWidth / 100;
      const y = welded.y * canvasHeight / 100
        + (point.y / 100 - 0.5) * welded.height * canvasHeight / 100;
      if (y >= rectangleTop - 0.5) continue;
      const normalizedRadius = Math.hypot(
        (x - ellipseCenterX) / ellipseRadiusX,
        (y - ellipseCenterY) / ellipseRadiusY,
      );
      maxRadialError = Math.max(
        maxRadialError,
        Math.abs(normalizedRadius - 1) * Math.min(ellipseRadiusX, ellipseRadiusY),
      );
      exposedSamples += 1;
    }
  }

  assert.ok(exposedSamples > 100, "the Weld output should retain a measurable exposed ellipse arc");
  assert.ok(maxRadialError < 0.05, `exposed Weld arc deviates ${maxRadialError} document units from the source ellipse`);
});

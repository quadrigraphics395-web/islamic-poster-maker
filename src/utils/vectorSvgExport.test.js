import test from "node:test";
import assert from "node:assert/strict";
import { exportCustomVectorsSvg } from "./vectorSvgExport.js";
import { parseProjectFile, serializeProjectFile } from "./projectFileManager.js";

test("SVG export retains editable path geometry, cubic handles, and vector styling", () => {
  const svg = exportCustomVectorsSvg([{
    id: "vector-1",
    type: "shape",
    shape: "custom",
    x: 45,
    y: 60,
    width: 30,
    height: 20,
    color: "#123456",
    strokeColor: "#abcdef",
    strokeWidth: 2,
    strokeEnabled: true,
    opacity: 75,
    paths: [{ closed: false, nodes: [
      { x: 0, y: 10, type: "smooth", out: { x: 4, y: 8 } },
      { x: 10, y: 20, type: "smooth", in: { x: -4, y: 2 } },
    ] }],
  }], { width: 1200, height: 1800 });

  assert.match(svg, /<svg[^>]+width="1200" height="1800"/);
  assert.match(svg, /<path data-object-id="vector-1"/);
  assert.match(svg, / C 4 18 6 22 10 20/);
  assert.match(svg, /fill="#123456"/);
  assert.match(svg, /stroke="#abcdef"/);
  assert.match(svg, /opacity="0\.75"/);
});

test("SVG export skips non-vector objects and safely escapes identifiers", () => {
  const svg = exportCustomVectorsSvg([
    { id: "text-1", type: "text", text: "not flattened" },
    { id: 'v&"1', type: "shape", shape: "custom", paths: [{ closed: true, nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }] }] },
  ]);
  assert.equal((svg.match(/<path /g) ?? []).length, 1);
  assert.match(svg, /data-object-id="v&amp;&quot;1"/);
  assert.match(svg, / Z/);
});

test("SVG export preserves vector fill and stroke opacity and corner style", () => {
  const svg = exportCustomVectorsSvg([{
    id: "styled-vector",
    type: "shape",
    shape: "custom",
    fillOpacity: 25,
    strokeOpacity: 60,
    strokeEnabled: true,
    strokeLineCap: "square",
    strokeLineJoin: "sharp",
    paths: [{ closed: true, nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }] }],
  }]);
  assert.match(svg, /fill-opacity="0\.25"/);
  assert.match(svg, /stroke-opacity="0\.6"/);
  assert.match(svg, /stroke-linecap="square"/);
  assert.match(svg, /stroke-linejoin="miter"/);
});

test("project file save and reopen preserves editable path nodes and handles", () => {
  const project = { objects: [{
    id: "vector-roundtrip",
    type: "shape",
    shape: "custom",
    paths: [{ closed: false, nodes: [
      { x: 10, y: 20, type: "smooth", in: { x: -2, y: 0 }, out: { x: 2, y: 5 } },
      { x: 90, y: 80, type: "corner", in: { x: 0, y: 0 }, out: { x: 0, y: 0 } },
    ] }],
  }] };
  const reopened = parseProjectFile(serializeProjectFile(project));
  assert.deepEqual(reopened.objects[0].paths, project.objects[0].paths);
});

test("SVG export includes contour objects that carry svgPathData instead of paths", () => {
  const svg = exportCustomVectorsSvg([{
    id: "contour-1",
    type: "shape",
    shape: "custom",
    x: 50,
    y: 50,
    width: 40,
    height: 40,
    color: "#d5ad62",
    svgPathData: "M 10 10 L 90 10 L 90 90 L 10 90 Z",
    contourSourceId: "source-1",
    contourStep: 1,
    contourDistance: 5,
    contourDirection: "outward",
  }]);
  assert.match(svg, /<path data-object-id="contour-1"/);
  assert.match(svg, /M 10 10 L 90 10 L 90 90 L 10 90 Z/);
});

test("SVG export keeps native and effect strokes independent", () => {
  const svg = exportCustomVectorsSvg([{
    id: "dual-stroke",
    type: "shape",
    shape: "custom",
    strokeEnabled: true,
    strokeColor: "#ff0000",
    strokeWidth: 3,
    strokeOpacity: 40,
    strokeLineJoin: "sharp",
    effectStrokeEnabled: true,
    effectStrokeColor: "#0000ff",
    effectStrokeWidth: 5,
    effectStrokeOpacity: 75,
    paths: [{ closed: true, nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }] }],
  }]);

  assert.match(svg, /data-object-id="dual-stroke"[^>]+stroke="#ff0000" stroke-opacity="0\.4" stroke-width="3"/);
  assert.match(svg, /data-object-id="dual-stroke-effect-stroke"[^>]+fill="none" stroke="#0000ff" stroke-opacity="0\.75" stroke-width="5"/);
  assert.equal((svg.match(/data-object-id="dual-stroke(?:-effect-stroke)?"/g) ?? []).length, 2);
  assert.match(svg, /data-object-id="dual-stroke-effect-stroke"[^>]+stroke-linejoin="miter"/);
  assert.ok(svg.indexOf('data-object-id="dual-stroke-effect-stroke"') < svg.indexOf('data-object-id="dual-stroke"'));
});

test("SVG export preserves normalized opacity from imported SVG vectors", () => {
  const svg = exportCustomVectorsSvg([{
    id: "imported-vector",
    type: "shape",
    shape: "custom",
    svgImported: true,
    fillOpacity: 1,
    strokeOpacity: 1,
    strokeEnabled: true,
    strokeColor: "#ff0000",
    svgPathData: "M0 0 L100 0 L50 100 Z",
  }]);

  assert.match(svg, /fill-opacity="1"/);
  assert.match(svg, /stroke="#ff0000" stroke-opacity="1"/);
});

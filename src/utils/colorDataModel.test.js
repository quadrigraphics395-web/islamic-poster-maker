import test from "node:test";
import assert from "node:assert/strict";
import {
  COLOR_DATA_REPRESENTATION,
  COLOR_DATA_SCHEMA_VERSION,
  createColorDataMetadata,
  ensureColorDataMetadata,
  inspectColorDataMetadata,
  DOCUMENT_COLOR_MODES,
  createDocumentColorSettings,
  ensureDocumentColorSettings,
  collectArtworkColors,
  applyProofColors,
  collectNativeCmykColors,
  cmykKey,
  cmykToRgbHex,
  createNativeCmykColorSpace,
  getNativeColorSpace,
  normalizeCmykValues,
  rgbHexToCmyk,
  withNativeColorSpace,
  withoutNativeColorSpaces,
} from "./colorDataModel.js";
import { normalizeHexColor } from "./colorPalette.js";
import { parseProjectFile, serializeProjectFile } from "./projectFileManager.js";

test("color metadata has a deterministic, versioned HEX/RGB descriptor", () => {
  const metadata = createColorDataMetadata();
  assert.deepEqual(metadata, { schemaVersion: 1, representation: "hex-rgb" });
  assert.equal(COLOR_DATA_SCHEMA_VERSION, 1);
  assert.equal(COLOR_DATA_REPRESENTATION, "hex-rgb");
  assert.equal(JSON.stringify(createColorDataMetadata()), JSON.stringify(createColorDataMetadata()));
});

test("missing and null metadata receive the current descriptor", () => {
  assert.deepEqual(ensureColorDataMetadata(undefined), createColorDataMetadata());
  assert.deepEqual(ensureColorDataMetadata(null), createColorDataMetadata());
  assert.equal(inspectColorDataMetadata(undefined).status, "missing");
});

test("HEX normalization keeps legacy color values and rejects invalid input", () => {
  assert.equal(normalizeHexColor("#ABC"), "#aabbcc");
  assert.equal(normalizeHexColor("#A1B2C3"), "#a1b2c3");
  assert.equal(normalizeHexColor(null), null);
  assert.equal(normalizeHexColor("orange"), null);
});

test("known metadata is validated without dropping extension fields", () => {
  const metadata = { ...createColorDataMetadata(), extension: { preserved: true } };
  assert.equal(inspectColorDataMetadata(metadata).supported, true);
  assert.deepEqual(ensureColorDataMetadata(metadata), metadata);
});

test("unknown versions and representations are preserved but never interpreted as supported", () => {
  const future = { schemaVersion: 47, representation: "future-profiled-color", payload: [1, 2] };
  assert.equal(inspectColorDataMetadata(future).status, "unsupported-version");
  assert.deepEqual(ensureColorDataMetadata(future), future);
  assert.equal(inspectColorDataMetadata({ schemaVersion: 1, representation: "cmyk" }).supported, false);
  assert.equal(inspectColorDataMetadata([]).status, "invalid");
});

test("legacy and versioned QPM projects round-trip colors, opacity, and unknown metadata", () => {
  const legacy = {
    version: 2,
    objects: [{ id: "shape", type: "shape", color: "#Ab12Cd", strokeColor: "#123456", fillOpacity: 37, strokeOpacity: 64 }],
  };
  const legacyReloaded = parseProjectFile(serializeProjectFile(legacy));
  assert.deepEqual(legacyReloaded, legacy);

  const project = {
    ...legacy,
    colorData: createColorDataMetadata(),
    objects: [{ ...legacy.objects[0], color: "#Ab12Cd", strokeColor: "#FEDCBA" }],
    optionalExtension: { keep: true },
  };
  const reloaded = parseProjectFile(serializeProjectFile(project));
  assert.deepEqual(reloaded, project);
  assert.equal(reloaded.objects[0].color, "#Ab12Cd");
  assert.equal(reloaded.objects[0].strokeColor, "#FEDCBA");
  assert.equal(reloaded.objects[0].fillOpacity, 37);
  assert.equal(reloaded.objects[0].strokeOpacity, 64);
  assert.deepEqual(reloaded.optionalExtension, { keep: true });
});

test("QPM parsing preserves unknown color metadata versions without interpreting them", () => {
  const futureMetadata = { schemaVersion: 99, representation: "future", payload: "opaque" };
  const project = parseProjectFile(serializeProjectFile({ objects: [], colorData: futureMetadata }));
  assert.deepEqual(project.colorData, futureMetadata);
  assert.equal(inspectColorDataMetadata(project.colorData).supported, false);
});

test("document mode defaults old and invalid values to RGB and preserves profile references", () => {
  assert.deepEqual(createDocumentColorSettings(), { mode: "rgb", profileId: null, renderingIntent: "relative", proofingIntent: "relative", blackPointCompensation: true });
  assert.equal(ensureDocumentColorSettings(null).mode, DOCUMENT_COLOR_MODES.RGB);
  assert.deepEqual(ensureDocumentColorSettings({ mode: "cmyk", profileId: "sha256-abcd" }).profileId, "sha256-abcd");
  assert.equal(ensureDocumentColorSettings({ mode: "bad" }).mode, "rgb");
});

test("proof sampling traverses groups and preview values never mutate source artwork", () => {
  const input = [{ id: "g", type: "group", children: [{ id: "s", color: "#ABCDEF", strokeColor: "#123456" }] }];
  const colors = collectArtworkColors(input, ["#ffffff", "not a color"]);
  assert.deepEqual(colors.sort(), ["#123456", "#abcdef", "#ffffff"]);
  const preview = applyProofColors(input[0], { "#abcdef": "#112233", "#123456": "#445566" });
  assert.equal(preview.children[0].color, "#112233");
  assert.equal(input[0].children[0].color, "#ABCDEF");
  assert.notEqual(preview, input[0]);
});

test("native CMYK entries validate, clamp, and round-trip naive conversions", () => {
  assert.deepEqual(normalizeCmykValues({ c: -5, m: 120, y: 33.333, k: "x" }), { c: 0, m: 100, y: 33.33, k: 0 });
  assert.equal(cmykToRgbHex({ c: 0, m: 100, y: 0, k: 0 }), "#ff00ff");
  assert.deepEqual(rgbHexToCmyk("#ff0000"), { c: 0, m: 100, y: 100, k: 0 });
  assert.deepEqual(rgbHexToCmyk("#000000"), { c: 0, m: 0, y: 0, k: 100 });
  assert.equal(rgbHexToCmyk("red"), null);
  const entry = createNativeCmykColorSpace({ c: 0, m: 100, y: 0, k: 0 }, "sha256-test");
  assert.deepEqual(entry, { mode: "cmyk", cmyk: { c: 0, m: 100, y: 0, k: 0 }, profileId: "sha256-test" });
  assert.equal(getNativeColorSpace({ colorSpaces: { color: entry } }, "color").profileId, "sha256-test");
  assert.equal(getNativeColorSpace({ colorSpaces: { color: { mode: "cmyk", cmyk: { c: "0", m: 0, y: 0, k: 0 } } } }, "color"), null);
  assert.equal(getNativeColorSpace({ color: "#ff0000" }, "color"), null);
  assert.equal(cmykKey(entry), "sha256-test|0,100,0,0");
});

test("native CMYK colors are collected separately and never RGB-proofed or mutated", () => {
  const magenta = createNativeCmykColorSpace({ c: 0, m: 100, y: 0, k: 0 }, "sha256-test");
  const shape = withNativeColorSpace({ id: "s", type: "shape", color: "#ff00ff", strokeColor: "#123456" }, "color", magenta);
  const group = { id: "g", type: "group", children: [shape] };
  assert.deepEqual(collectArtworkColors([group]), ["#123456"]);
  const native = collectNativeCmykColors([group, shape]);
  assert.equal(native.length, 1);
  assert.deepEqual(native[0], { key: "sha256-test|0,100,0,0", cmyk: { c: 0, m: 100, y: 0, k: 0 }, profileId: "sha256-test" });
  const preview = applyProofColors(group, { "#123456": "#445566", "#ff00ff": "#000000" }, { "sha256-test|0,100,0,0": "#d6007f" });
  assert.equal(preview.children[0].color, "#d6007f");
  assert.equal(preview.children[0].strokeColor, "#445566");
  assert.equal(shape.color, "#ff00ff");
  assert.deepEqual(shape.colorSpaces.color, magenta);
  const withoutDisplay = applyProofColors(shape, { "#ff00ff": "#000000" });
  assert.equal(withoutDisplay.color, "#ff00ff");
});

test("native CMYK entries set and clear per field without touching other fields", () => {
  const base = { id: "t", type: "text", color: "#ff00ff", strokeColor: "#00ff00", gradientColor1: "#0000ff" };
  const entry = createNativeCmykColorSpace({ c: 10, m: 20, y: 30, k: 40 }, null);
  const withFill = withNativeColorSpace(base, "color", entry);
  const withStroke = withNativeColorSpace(withFill, "strokeColor", createNativeCmykColorSpace({ c: 1, m: 2, y: 3, k: 4 }, "sha256-x"));
  const cleared = withoutNativeColorSpaces(withStroke, ["color"]);
  assert.equal(getNativeColorSpace(cleared, "color"), null);
  assert.equal(getNativeColorSpace(cleared, "strokeColor").profileId, "sha256-x");
  assert.equal("colorSpaces" in withoutNativeColorSpaces(cleared, ["strokeColor"]), false);
  assert.equal(base.colorSpaces, undefined);
});

test("native CMYK applies to gradient color fields without touching RGB stops", () => {
  const entry = createNativeCmykColorSpace({ c: 0, m: 100, y: 0, k: 0 }, "sha256-test");
  const text = withNativeColorSpace({ id: "t", type: "text", fillMode: "gradient", color: "#111111", gradientColor1: "#ff00ff", gradientColor2: "#123456" }, "gradientColor1", entry);
  assert.deepEqual(collectArtworkColors([text]).sort(), ["#111111", "#123456"]);
  assert.deepEqual(collectNativeCmykColors([text]).map((item) => item.key), ["sha256-test|0,100,0,0"]);
  const preview = applyProofColors(text, { "#123456": "#445566" }, { "sha256-test|0,100,0,0": "#d6007f" });
  assert.equal(preview.gradientColor1, "#d6007f");
  assert.equal(preview.gradientColor2, "#445566");
  assert.equal(text.gradientColor1, "#ff00ff");
});

test("native CMYK values survive QPM serialization and legacy RGB files stay unchanged", () => {
  const entry = createNativeCmykColorSpace({ c: 0, m: 100, y: 0, k: 0 }, "sha256-test");
  const shape = withNativeColorSpace({ id: "s", type: "shape", color: "#ff00ff", strokeColor: "#123456" }, "color", entry);
  const project = {
    colorSettings: { mode: "cmyk", profileId: "sha256-test", renderingIntent: "relative", proofingIntent: "relative", blackPointCompensation: true },
    objects: [shape],
  };
  const reloaded = parseProjectFile(serializeProjectFile(project));
  assert.deepEqual(reloaded, project);
  assert.deepEqual(getNativeColorSpace(reloaded.objects[0], "color"), entry);
  const cloned = JSON.parse(JSON.stringify(reloaded.objects));
  assert.deepEqual(getNativeColorSpace(cloned[0], "color"), entry);
  const legacy = parseProjectFile(serializeProjectFile({ objects: [{ id: "old", type: "shape", color: "#123456" }] }));
  assert.equal(getNativeColorSpace(legacy.objects[0], "color"), null);
  assert.deepEqual(collectNativeCmykColors(legacy.objects), []);
});

test("native CMYK channel matrix, alpha, mixed RGB artwork, and repeated QPM cycles remain exact", () => {
  const cases = [
    { c: 0, m: 0, y: 0, k: 0, opacity: 100 },
    { c: 100, m: 0, y: 0, k: 0, opacity: 100 },
    { c: 0, m: 100, y: 0, k: 0, opacity: 100 },
    { c: 0, m: 0, y: 100, k: 0, opacity: 100 },
    { c: 0, m: 0, y: 0, k: 100, opacity: 100 },
    { c: 17.25, m: 42.5, y: 68.75, k: 9.1, opacity: 100 },
    { c: 100, m: 100, y: 100, k: 100, opacity: 50 },
    { c: 0.01, m: 99.99, y: 50.55, k: 0, opacity: 0 },
  ];
  const objects = cases.map((value, index) => withNativeColorSpace({
    id: `native-${index}`,
    type: "shape",
    color: cmykToRgbHex(value),
    fillOpacity: value.opacity,
    strokeColor: "#123456",
  }, "color", createNativeCmykColorSpace(value, "sha256-test")));
  objects.push({ id: "legacy-rgb", type: "shape", color: "#12ab34", fillOpacity: 67 });
  const project = { colorSettings: createDocumentColorSettings("cmyk", "sha256-test"), objects };

  let current = project;
  for (let cycle = 0; cycle < 3; cycle += 1) {
    const serialized = serializeProjectFile(current);
    const raw = JSON.parse(serialized).project;
    current = parseProjectFile(serialized);
    assert.deepEqual(current.objects, raw.objects);
    for (let index = 0; index < cases.length; index += 1) {
      assert.deepEqual(getNativeColorSpace(current.objects[index], "color")?.cmyk, {
        c: cases[index].c,
        m: cases[index].m,
        y: cases[index].y,
        k: cases[index].k,
      });
      assert.equal(current.objects[index].fillOpacity, cases[index].opacity);
      assert.equal(getNativeColorSpace(current.objects[index], "color")?.cmyk.k === 0, cases[index].k === 0);
    }
    assert.equal(getNativeColorSpace(current.objects.at(-1), "color"), null);
    assert.equal(current.objects.at(-1).color, "#12ab34");
  }
});

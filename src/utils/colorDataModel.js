/**
 * Versioned document-level color metadata. Object paint stays in the existing
 * `color` / `strokeColor` HEX properties; opacity remains in its existing
 * numeric properties. This metadata describes that legacy representation and
 * does not migrate, convert, or duplicate object colors.
 */
export const COLOR_DATA_SCHEMA_VERSION = 1;
export const COLOR_DATA_REPRESENTATION = "hex-rgb";
export const DOCUMENT_COLOR_MODES = Object.freeze({ RGB: "rgb", CMYK: "cmyk" });

export function createDocumentColorSettings(mode = DOCUMENT_COLOR_MODES.RGB, profileId = null) {
  return { mode: mode === DOCUMENT_COLOR_MODES.CMYK ? DOCUMENT_COLOR_MODES.CMYK : DOCUMENT_COLOR_MODES.RGB, profileId: mode === DOCUMENT_COLOR_MODES.CMYK ? profileId : null, renderingIntent: "relative", proofingIntent: "relative", blackPointCompensation: true };
}

const PROOF_INTENTS = new Set(["perceptual", "relative", "saturation", "absolute"]);

export function ensureDocumentColorSettings(settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return createDocumentColorSettings();
  const mode = settings.mode === DOCUMENT_COLOR_MODES.CMYK ? DOCUMENT_COLOR_MODES.CMYK : DOCUMENT_COLOR_MODES.RGB;
  const profileId = mode === DOCUMENT_COLOR_MODES.CMYK && typeof settings.profileId === "string" && settings.profileId ? settings.profileId : null;
  return {
    ...settings,
    mode,
    profileId,
    renderingIntent: PROOF_INTENTS.has(settings.renderingIntent) ? settings.renderingIntent : "relative",
    proofingIntent: PROOF_INTENTS.has(settings.proofingIntent) ? settings.proofingIntent : "relative",
    blackPointCompensation: typeof settings.blackPointCompensation === "boolean" ? settings.blackPointCompensation : true,
  };
}

export const COLOR_PAINT_FIELDS = Object.freeze(["color", "strokeColor", "effectStrokeColor", "gradientColor1", "gradientColor2", "gradientColor3", "shadowColor", "glowColor", "innerShadowColor", "imageOutlineColor", "imageShadowColor", "imageInnerShadowColor"]);

export function normalizeCmykValues(values) {
  const clamp = (value) => {
    const number = typeof value === "number" && Number.isFinite(value) ? value : 0;
    return Math.round(Math.min(100, Math.max(0, number)) * 100) / 100;
  };
  return { c: clamp(values?.c), m: clamp(values?.m), y: clamp(values?.y), k: clamp(values?.k) };
}

export function normalizeNativeColorSpace(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry) || entry.mode !== "cmyk" || !entry.cmyk || typeof entry.cmyk !== "object" || Array.isArray(entry.cmyk)) return null;
  const { c, m, y, k } = entry.cmyk;
  if (![c, m, y, k].every((value) => typeof value === "number" && Number.isFinite(value))) return null;
  return { mode: "cmyk", cmyk: normalizeCmykValues(entry.cmyk), profileId: typeof entry.profileId === "string" && entry.profileId ? entry.profileId : null };
}

export function createNativeCmykColorSpace(cmyk, profileId = null) {
  return normalizeNativeColorSpace({ mode: "cmyk", cmyk, profileId });
}

export function getNativeColorSpace(object, field) {
  if (!object || typeof object !== "object") return null;
  const spaces = object.colorSpaces;
  if (!spaces || typeof spaces !== "object" || Array.isArray(spaces)) return null;
  return normalizeNativeColorSpace(spaces[field]);
}

export function cmykKey(entry) {
  const normalized = normalizeNativeColorSpace(entry);
  if (!normalized) return "";
  const { c, m, y, k } = normalized.cmyk;
  return `${normalized.profileId ?? ""}|${c},${m},${y},${k}`;
}

export function withNativeColorSpace(object, field, entry) {
  if (!object || typeof object !== "object") return object;
  const next = { ...object };
  const current = object.colorSpaces && typeof object.colorSpaces === "object" && !Array.isArray(object.colorSpaces) ? object.colorSpaces : {};
  const spaces = { ...current };
  const valid = entry ? normalizeNativeColorSpace(entry) : null;
  if (valid) spaces[field] = valid;
  else delete spaces[field];
  if (Object.keys(spaces).length) next.colorSpaces = spaces;
  else delete next.colorSpaces;
  return next;
}

export function withoutNativeColorSpaces(object, fields) {
  let next = object;
  for (const field of fields) next = withNativeColorSpace(next, field, null);
  return next;
}

export function cmykToRgbHex(values) {
  const { c, m, y, k } = normalizeCmykValues(values);
  const channel = (value) => Math.round(255 * (1 - value / 100) * (1 - k / 100)).toString(16).padStart(2, "0");
  return `#${channel(c)}${channel(m)}${channel(y)}`;
}

export function rgbHexToCmyk(hex) {
  if (typeof hex !== "string" || !/^#[\da-f]{6}$/i.test(hex)) return null;
  const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const k = 1 - Math.max(r, g, b);
  const convert = (channel) => (k >= 1 ? 0 : (1 - channel - k) / (1 - k)) * 100;
  return normalizeCmykValues({ c: convert(r), m: convert(g), y: convert(b), k: k * 100 });
}

export function collectNativeCmykColors(objects) {
  const byKey = new Map();
  const visit = (object) => {
    if (!object || typeof object !== "object") return;
    for (const field of COLOR_PAINT_FIELDS) {
      const entry = getNativeColorSpace(object, field);
      if (!entry) continue;
      const key = cmykKey(entry);
      if (!byKey.has(key)) byKey.set(key, { key, cmyk: entry.cmyk, profileId: entry.profileId });
    }
    if (Array.isArray(object.children)) object.children.forEach(visit);
  };
  (Array.isArray(objects) ? objects : []).forEach(visit);
  return [...byKey.values()];
}

export function collectArtworkColors(objects, extraColors = []) {
  const colors = new Set(extraColors.filter((color) => typeof color === "string" && /^#[\da-f]{6}$/i.test(color)));
  const visit = (object) => {
    if (!object || typeof object !== "object") return;
    for (const key of COLOR_PAINT_FIELDS) {
      if (getNativeColorSpace(object, key)) continue;
      const value = object[key];
      if (typeof value === "string" && /^#[\da-f]{6}$/i.test(value)) colors.add(value.toLowerCase());
    }
    if (Array.isArray(object.children)) object.children.forEach(visit);
  };
  objects.forEach(visit);
  return [...colors];
}

export function applyProofColors(object, proofColors, cmykDisplayColors = {}) {
  if (!object || typeof object !== "object") return object;
  const next = { ...object };
  for (const key of COLOR_PAINT_FIELDS) {
    const value = object[key];
    if (typeof value !== "string") continue;
    const native = getNativeColorSpace(object, key);
    if (native) {
      const display = cmykDisplayColors?.[cmykKey(native)];
      if (display) next[key] = display;
    } else if (proofColors?.[value.toLowerCase()]) next[key] = proofColors[value.toLowerCase()];
  }
  if (Array.isArray(object.children)) next.children = object.children.map((child) => applyProofColors(child, proofColors, cmykDisplayColors));
  return next;
}

export function createColorDataMetadata() {
  return {
    schemaVersion: COLOR_DATA_SCHEMA_VERSION,
    representation: COLOR_DATA_REPRESENTATION,
  };
}

/**
 * Missing metadata gets a minimal current descriptor. Supported metadata is
 * returned unchanged, including extension fields. Unsupported/unknown data is
 * also returned unchanged so callers can preserve it without interpreting it.
 */
export function ensureColorDataMetadata(metadata) {
  if (metadata == null) return createColorDataMetadata();
  return metadata;
}

export function inspectColorDataMetadata(metadata) {
  if (metadata == null) return { status: "missing", supported: true };
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return { status: "invalid", supported: false };
  }
  if (metadata.schemaVersion !== COLOR_DATA_SCHEMA_VERSION) {
    return { status: "unsupported-version", supported: false, version: metadata.schemaVersion };
  }
  if (metadata.representation !== COLOR_DATA_REPRESENTATION) {
    return { status: "unsupported-representation", supported: false, representation: metadata.representation };
  }
  return { status: "supported", supported: true, version: COLOR_DATA_SCHEMA_VERSION };
}

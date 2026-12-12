export const IMAGE_ASSET_REF_PREFIX = "asset:";
export const PLACEHOLDER_IMAGE_SRC = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const assets = new Map();
let assetCounter = 0;

function createAssetId() {
  assetCounter += 1;
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `img-${assetCounter}-${random}`;
}

function createBlobUrl(blob) {
  try {
    return globalThis.URL?.createObjectURL?.(blob) ?? null;
  } catch {
    return null;
  }
}

export function isImageAssetRef(value) {
  return typeof value === "string" && value.startsWith(IMAGE_ASSET_REF_PREFIX);
}

export function imageAssetRefId(value) {
  return isImageAssetRef(value) ? value.slice(IMAGE_ASSET_REF_PREFIX.length) : null;
}

export function registerImageBlob(blob, meta = {}) {
  if (!blob || typeof blob.arrayBuffer !== "function") {
    throw new Error("Image asset data is unavailable.");
  }
  const id = createAssetId();
  const asset = {
    id,
    ref: `${IMAGE_ASSET_REF_PREFIX}${id}`,
    blob,
    url: createBlobUrl(blob),
    type: blob.type || meta.type || "application/octet-stream",
    size: Number(blob.size) || 0,
    name: meta.name ?? null,
    width: meta.width ?? null,
    height: meta.height ?? null,
    animated: false,
    derivatives: { proxy: null, thumb: null },
    derivativeState: "idle",
    probePromise: null,
    generationPromise: null,
  };
  assets.set(id, asset);
  void probeImageAssetDimensions(asset.ref);
  return asset;
}

export function getImageAsset(refOrId) {
  if (typeof refOrId !== "string" || !refOrId) return null;
  const id = isImageAssetRef(refOrId) ? refOrId.slice(IMAGE_ASSET_REF_PREFIX.length) : refOrId;
  return assets.get(id) ?? null;
}

export function hasImageAsset(refOrId) {
  return getImageAsset(refOrId) !== null;
}

export function getImageAssetUrl(refOrId) {
  return getImageAsset(refOrId)?.url ?? null;
}

export function imageAssetSize(refOrId) {
  return getImageAsset(refOrId)?.size ?? 0;
}

export function resolveImageSource(value) {
  if (isImageAssetRef(value)) return getImageAssetUrl(value) ?? PLACEHOLDER_IMAGE_SRC;
  return value ?? null;
}

export function dataUrlToBlob(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) return null;
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex < 0) return null;
  const header = dataUrl.slice(5, commaIndex);
  const mimeType = header.split(";")[0] || "application/octet-stream";
  const data = dataUrl.slice(commaIndex + 1);
  try {
    if (header.toLowerCase().includes(";base64")) {
      const binary = atob(data);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      return new Blob([bytes], { type: mimeType });
    }
    return new Blob([new TextEncoder().encode(decodeURIComponent(data))], { type: mimeType });
  } catch {
    return null;
  }
}

export async function blobToDataUrl(blob) {
  if (!blob || typeof blob.arrayBuffer !== "function") return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

export function registerImageDataUrl(dataUrl, meta = {}) {
  const blob = dataUrlToBlob(dataUrl);
  if (!blob) return null;
  return registerImageBlob(blob, meta);
}

export async function imageAssetToDataUrl(ref) {
  const asset = getImageAsset(ref);
  if (!asset) return null;
  return blobToDataUrl(asset.blob);
}

function walkObjectList(list, visit) {
  if (!Array.isArray(list)) return;
  for (const object of list) {
    if (!object || typeof object !== "object") continue;
    visit(object);
    if (Array.isArray(object.children)) walkObjectList(object.children, visit);
  }
}

function walkProjectLists(project, visit) {
  walkObjectList(project?.objects, visit);
  if (Array.isArray(project?.pages)) {
    for (const page of project.pages) walkObjectList(page?.objects, visit);
  }
}

export function collectImageRefsFromObjects(list) {
  const refs = new Set();
  walkObjectList(list, (object) => {
    if (isImageAssetRef(object.src)) refs.add(object.src);
    if (isImageAssetRef(object.imageFillSrc)) refs.add(object.imageFillSrc);
  });
  return refs;
}

export function collectImageRefsFromProject(project) {
  const refs = collectImageRefsFromObjects(project?.objects);
  if (isImageAssetRef(project?.backgroundImage)) refs.add(project.backgroundImage);
  if (Array.isArray(project?.pages)) {
    for (const page of project.pages) {
      for (const ref of collectImageRefsFromObjects(page?.objects)) refs.add(ref);
    }
  }
  return refs;
}

function cloneProjectData(project) {
  if (globalThis.structuredClone) {
    try {
      return structuredClone(project);
    } catch {
    }
  }
  return JSON.parse(JSON.stringify(project));
}

export function projectHasEmbeddedImages(project) {
  if (typeof project?.backgroundImage === "string" && project.backgroundImage.startsWith("data:image/")) return true;
  let found = false;
  walkProjectLists(project, (object) => {
    if (found) return;
    if (typeof object.src === "string" && object.src.startsWith("data:image/")) found = true;
    if (typeof object.imageFillSrc === "string" && object.imageFillSrc.startsWith("data:image/")) found = true;
  });
  return found;
}

export async function convertProjectRefsToDataUrls(project) {
  const converted = cloneProjectData(project);
  const replacements = new Map();
  for (const ref of collectImageRefsFromProject(converted)) {
    const dataUrl = await imageAssetToDataUrl(ref);
    if (!dataUrl) {
      throw new Error("A poster image is missing from this session and cannot be saved. Reimport the image and try again.");
    }
    replacements.set(ref, dataUrl);
  }
  if (replacements.has(converted?.backgroundImage)) {
    converted.backgroundImage = replacements.get(converted.backgroundImage);
  }
  walkProjectLists(converted, (object) => {
    if (replacements.has(object.src)) object.src = replacements.get(object.src);
    if (replacements.has(object.imageFillSrc)) object.imageFillSrc = replacements.get(object.imageFillSrc);
  });
  return converted;
}

export function materializeProjectDataUrls(project) {
  const materialized = cloneProjectData(project);
  const byDataUrl = new Map();
  const toRef = (value) => {
    if (typeof value !== "string" || !value.startsWith("data:image/")) return value;
    if (!byDataUrl.has(value)) {
      const asset = registerImageDataUrl(value);
      byDataUrl.set(value, asset ? asset.ref : value);
    }
    return byDataUrl.get(value);
  };
  if (typeof materialized?.backgroundImage === "string") {
    materialized.backgroundImage = toRef(materialized.backgroundImage);
  }
  walkProjectLists(materialized, (object) => {
    if (typeof object.src === "string") object.src = toRef(object.src);
    if (typeof object.imageFillSrc === "string") object.imageFillSrc = toRef(object.imageFillSrc);
  });
  return materialized;
}

export function pruneImageAssets(keepRefs) {
  const keep = new Set();
  for (const ref of keepRefs ?? []) {
    const id = imageAssetRefId(ref) ?? ref;
    if (typeof id === "string" && id) keep.add(id);
  }
  let removed = 0;
  for (const [id, asset] of [...assets.entries()]) {
    if (keep.has(id)) continue;
    try {
      if (asset.url) globalThis.URL?.revokeObjectURL?.(asset.url);
    } catch {
    }
    revokeDerivativeUrls(asset);
    derivativeLru.delete(id);
    assets.delete(id);
    removed += 1;
  }
  return removed;
}

export function getImageAssetStoreStats() {
  let totalBytes = 0;
  for (const asset of assets.values()) totalBytes += asset.size || 0;
  return { count: assets.size, totalBytes };
}

export function clearImageAssets() {
  return pruneImageAssets(new Set());
}

export const PROXY_MAX_PIXELS = 5_000_000;
export const THUMB_MAX_PIXELS = 250_000;
export const DERIVATIVE_CACHE_BUDGET_BYTES = 256 * 1024 * 1024;

const DERIVATIVE_BYTES_PER_PIXEL = 4;
const derivativeListeners = new Set();
const derivativeLru = new Map();

export function classifyImageAssetType(type, name = null) {
  const mime = String(type ?? "").toLowerCase();
  const fileName = String(name ?? "").toLowerCase();
  if (mime.includes("svg") || fileName.endsWith(".svg")) return "svg";
  if (mime.includes("gif") || fileName.endsWith(".gif")) return "gif";
  return "raster";
}

export function scaledDerivativeSize(width, height, maxPixels) {
  const sourceWidth = Math.max(1, Math.round(Number(width)) || 1);
  const sourceHeight = Math.max(1, Math.round(Number(height)) || 1);
  if (sourceWidth * sourceHeight <= maxPixels) return { width: sourceWidth, height: sourceHeight };
  const scale = Math.sqrt(maxPixels / (sourceWidth * sourceHeight));
  return {
    width: Math.max(1, Math.floor(sourceWidth * scale)),
    height: Math.max(1, Math.floor(sourceHeight * scale)),
  };
}

export function getDerivativePlan(width, height, kind = "raster") {
  const sourceWidth = Math.max(0, Math.round(Number(width)) || 0);
  const sourceHeight = Math.max(0, Math.round(Number(height)) || 0);
  if (kind !== "raster" || !sourceWidth || !sourceHeight || sourceWidth * sourceHeight <= PROXY_MAX_PIXELS) {
    return { proxy: null, thumb: null, skip: true };
  }
  return {
    proxy: scaledDerivativeSize(sourceWidth, sourceHeight, PROXY_MAX_PIXELS),
    thumb: scaledDerivativeSize(sourceWidth, sourceHeight, THUMB_MAX_PIXELS),
    skip: false,
  };
}

function headerText(bytes, start, length) {
  let text = "";
  for (let index = start; index < start + length && index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

export function parseImageHeaderDimensions(bytes) {
  if (!bytes || bytes.length < 10) return null;
  const u16le = (offset) => bytes[offset] | (bytes[offset + 1] << 8);
  const u16be = (offset) => (bytes[offset] << 8) | bytes[offset + 1];
  const u32be = (offset) => (((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0);
  const i32le = (offset) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24);
  if (bytes.length >= 24 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) {
    const width = u32be(16);
    const height = u32be(20);
    return width > 0 && height > 0 ? { width, height, animated: false } : null;
  }
  if (headerText(bytes, 0, 4) === "GIF8" && bytes.length >= 10) {
    const width = u16le(6);
    const height = u16le(8);
    return width > 0 && height > 0 ? { width, height, animated: true } : null;
  }
  if (headerText(bytes, 0, 2) === "BM" && bytes.length >= 26) {
    const width = i32le(18);
    const height = Math.abs(i32le(22));
    return width > 0 && height > 0 ? { width, height, animated: false } : null;
  }
  if (headerText(bytes, 0, 4) === "RIFF" && headerText(bytes, 8, 4) === "WEBP" && bytes.length >= 30) {
    const chunk = headerText(bytes, 12, 4);
    if (chunk === "VP8X") {
      const animated = (bytes[20] & 0x02) !== 0;
      const width = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16)) + 1;
      const height = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
      return width > 0 && height > 0 ? { width, height, animated } : null;
    }
    if (chunk === "VP8 ") {
      const width = u16le(26) & 0x3fff;
      const height = u16le(28) & 0x3fff;
      return width > 0 && height > 0 ? { width, height, animated: false } : null;
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const packed = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0;
      const width = (packed & 0x3fff) + 1;
      const height = ((packed >>> 14) & 0x3fff) + 1;
      return { width, height, animated: false };
    }
    return null;
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xff || marker === 0x00) {
        offset += 1;
        continue;
      }
      const isStandalone = marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
      if (isStandalone) {
        offset += 2;
        continue;
      }
      const segmentLength = u16be(offset + 2);
      if (segmentLength < 2) return null;
      const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isStartOfFrame) {
        const height = u16be(offset + 5);
        const width = u16be(offset + 7);
        return width > 0 && height > 0 ? { width, height, animated: false } : null;
      }
      offset += 2 + segmentLength;
    }
  }
  return null;
}

export function parseSvgDimensions(text) {
  if (typeof text !== "string") return null;
  const svgTag = text.match(/<svg\b[^>]*>/i)?.[0];
  if (!svgTag) return null;
  const readAttribute = (name) => svgTag.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1] ?? null;
  const readNumber = (value) => {
    const match = String(value ?? "").match(/^-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  };
  let width = readNumber(readAttribute("width"));
  let height = readNumber(readAttribute("height"));
  if (!(width > 0) || !(height > 0)) {
    const viewBox = readAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
    if (viewBox?.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
      width = viewBox[2];
      height = viewBox[3];
    }
  }
  if (!(width > 0) || !(height > 0)) return null;
  return { width: Math.round(width), height: Math.round(height), animated: false };
}

async function decodeDimensionsViaImage(asset) {
  if (typeof document === "undefined" || typeof Image === "undefined" || !asset.url) return null;
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Image dimensions could not be decoded."));
      image.src = asset.url;
    });
    return image.naturalWidth > 0 && image.naturalHeight > 0
      ? { width: image.naturalWidth, height: image.naturalHeight, animated: false }
      : null;
  } catch {
    return null;
  }
}

export function probeImageAssetDimensions(refOrId) {
  const asset = getImageAsset(refOrId);
  if (!asset) return Promise.resolve(null);
  if (asset.width && asset.height) {
    return Promise.resolve({ width: asset.width, height: asset.height, animated: asset.animated });
  }
  if (asset.probePromise) return asset.probePromise;
  asset.probePromise = (async () => {
    try {
      const bytes = new Uint8Array(await asset.blob.slice(0, 262144).arrayBuffer());
      let dimensions = parseImageHeaderDimensions(bytes);
      if (!dimensions && classifyImageAssetType(asset.type, asset.name) === "svg") {
        dimensions = parseSvgDimensions(await asset.blob.slice(0, 65536).text());
      }
      if (!dimensions) dimensions = await decodeDimensionsViaImage(asset);
      if (dimensions) {
        asset.width = dimensions.width;
        asset.height = dimensions.height;
        asset.animated = Boolean(dimensions.animated);
        maybeKickDerivatives(asset);
      }
      return dimensions;
    } catch {
      return null;
    }
  })();
  return asset.probePromise;
}

export function subscribeImageDerivatives(listener) {
  derivativeListeners.add(listener);
  return () => derivativeListeners.delete(listener);
}

function notifyDerivativeListeners(asset) {
  for (const listener of [...derivativeListeners]) {
    try {
      listener(asset.ref);
    } catch {
    }
  }
}

function revokeDerivativeUrl(derivative) {
  try {
    if (derivative?.url) globalThis.URL?.revokeObjectURL?.(derivative.url);
  } catch {
  }
}

function revokeDerivativeUrls(asset) {
  revokeDerivativeUrl(asset.derivatives?.proxy);
  revokeDerivativeUrl(asset.derivatives?.thumb);
}

function clearDerivatives(asset, state = "idle") {
  revokeDerivativeUrls(asset);
  asset.derivatives = { proxy: null, thumb: null };
  asset.derivativeState = state;
  derivativeLru.delete(asset.id);
}

function touchDerivative(asset) {
  if (!asset.derivatives?.proxy && !asset.derivatives?.thumb) return;
  derivativeLru.delete(asset.id);
  derivativeLru.set(asset.id, true);
}

function derivativeBytesOf(asset) {
  return (asset.derivatives?.proxy?.bytes ?? 0) + (asset.derivatives?.thumb?.bytes ?? 0);
}

export function getDerivativeStats() {
  let totalBytes = 0;
  let proxyCount = 0;
  let thumbCount = 0;
  for (const asset of assets.values()) {
    totalBytes += derivativeBytesOf(asset);
    if (asset.derivatives?.proxy) proxyCount += 1;
    if (asset.derivatives?.thumb) thumbCount += 1;
  }
  return { proxyCount, thumbCount, totalBytes, budgetBytes: DERIVATIVE_CACHE_BUDGET_BYTES };
}

function enforceDerivativeBudget(protectId = null) {
  let totalBytes = getDerivativeStats().totalBytes;
  if (totalBytes <= DERIVATIVE_CACHE_BUDGET_BYTES) return;
  for (const id of [...derivativeLru.keys()]) {
    if (totalBytes <= DERIVATIVE_CACHE_BUDGET_BYTES) break;
    if (id === protectId) continue;
    const asset = assets.get(id);
    if (!asset) {
      derivativeLru.delete(id);
      continue;
    }
    totalBytes -= derivativeBytesOf(asset);
    clearDerivatives(asset, "idle");
  }
}

async function decodeSourceImage(asset) {
  const createBitmap = globalThis.createImageBitmap;
  if (typeof createBitmap === "function") {
    const attempts = [
      () => createBitmap(asset.blob, { colorSpaceConversion: "none", imageOrientation: "from-image" }),
      () => createBitmap(asset.blob),
    ];
    for (const attempt of attempts) {
      try {
        const bitmap = await attempt();
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => {
            try {
              bitmap.close?.();
            } catch {
            }
          },
        };
      } catch {
      }
    }
  }
  if (typeof document === "undefined" || typeof Image === "undefined" || !asset.url) {
    throw new Error("Image decoding is unavailable in this browser.");
  }
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error("The image could not be decoded for display."));
    image.src = asset.url;
  });
  if (!image.naturalWidth || !image.naturalHeight) throw new Error("The image could not be decoded for display.");
  return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => {} };
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((result) => resolve(result), type, quality);
    } catch {
      resolve(null);
    }
  });
}

async function renderDerivative(decoded, size) {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable.");
  context.drawImage(decoded.source, 0, 0, size.width, size.height);
  let blob = await canvasToBlob(canvas, "image/webp", 0.9);
  if (!blob) blob = await canvasToBlob(canvas, "image/png", undefined);
  if (!blob) throw new Error("The display image could not be encoded.");
  return {
    url: createBlobUrl(blob),
    width: size.width,
    height: size.height,
    bytes: size.width * size.height * DERIVATIVE_BYTES_PER_PIXEL,
    blobSize: blob.size,
  };
}

function maybeKickDerivatives(asset) {
  if (!asset) return null;
  if (["generating", "ready", "failed", "skipped"].includes(asset.derivativeState)) return null;
  const kind = classifyImageAssetType(asset.type, asset.name);
  if (kind !== "raster" || asset.animated) {
    asset.derivativeState = "skipped";
    return null;
  }
  if (!asset.width || !asset.height) {
    void probeImageAssetDimensions(asset.ref);
    return null;
  }
  if (asset.width * asset.height <= PROXY_MAX_PIXELS) {
    asset.derivativeState = "skipped";
    return null;
  }
  return ensureImageDerivatives(asset.ref);
}

export function ensureImageDerivatives(refOrId) {
  const asset = getImageAsset(refOrId);
  if (!asset) return Promise.resolve(null);
  if (asset.generationPromise) return asset.generationPromise;
  if (asset.derivativeState === "ready") return Promise.resolve(asset.derivatives);
  if (asset.derivativeState === "failed" || asset.derivativeState === "skipped") return Promise.resolve(null);
  if (classifyImageAssetType(asset.type, asset.name) !== "raster" || asset.animated) {
    asset.derivativeState = "skipped";
    return Promise.resolve(null);
  }
  asset.derivativeState = "generating";
  asset.generationPromise = (async () => {
    let decoded = null;
    try {
      if (typeof document === "undefined") throw new Error("Canvas 2D is unavailable.");
      decoded = await decodeSourceImage(asset);
      if (assets.get(asset.id) !== asset) return null;
      if (decoded.width && decoded.height) {
        asset.width = decoded.width;
        asset.height = decoded.height;
      }
      const plan = getDerivativePlan(asset.width, asset.height, "raster");
      if (plan.skip) {
        asset.derivativeState = "skipped";
        return null;
      }
      if (plan.thumb) {
        asset.derivatives.thumb = await renderDerivative(decoded, plan.thumb);
        if (assets.get(asset.id) !== asset) {
          revokeDerivativeUrls(asset);
          return null;
        }
        touchDerivative(asset);
        notifyDerivativeListeners(asset);
      }
      if (plan.proxy) {
        asset.derivatives.proxy = await renderDerivative(decoded, plan.proxy);
        if (assets.get(asset.id) !== asset) {
          revokeDerivativeUrls(asset);
          return null;
        }
        touchDerivative(asset);
      }
      asset.derivativeState = "ready";
      enforceDerivativeBudget(asset.id);
      notifyDerivativeListeners(asset);
      return asset.derivatives;
    } catch {
      if (assets.get(asset.id) === asset) asset.derivativeState = "failed";
      return null;
    } finally {
      decoded?.close?.();
      asset.generationPromise = null;
    }
  })();
  return asset.generationPromise;
}

export function getImageAssetBlob(refOrId) {
  return getImageAsset(refOrId)?.blob ?? null;
}

export function registerImageBlobWithId(id, blob, meta = {}) {
  if (typeof id !== "string" || !id) throw new Error("Image asset identifier is required.");
  if (!blob || typeof blob.arrayBuffer !== "function") throw new Error("Image asset data is unavailable.");
  const existing = assets.get(id);
  if (existing) return existing;
  const asset = {
    id,
    ref: `${IMAGE_ASSET_REF_PREFIX}${id}`,
    blob,
    url: createBlobUrl(blob),
    type: blob.type || meta.type || "application/octet-stream",
    size: Number(blob.size) || 0,
    name: meta.name ?? null,
    width: meta.width ?? null,
    height: meta.height ?? null,
    animated: false,
    derivatives: { proxy: null, thumb: null },
    derivativeState: "idle",
    probePromise: null,
    generationPromise: null,
  };
  assets.set(id, asset);
  void probeImageAssetDimensions(asset.ref);
  return asset;
}

export function resolveDisplayImageSource(value, estimatedWidthPx = null) {
  if (!isImageAssetRef(value)) return resolveImageSource(value);
  const asset = getImageAsset(value);
  if (!asset) return PLACEHOLDER_IMAGE_SRC;
  maybeKickDerivatives(asset);
  touchDerivative(asset);
  const originalUrl = asset.url ?? PLACEHOLDER_IMAGE_SRC;
  const estimatedWidth = Number(estimatedWidthPx) > 0 ? Number(estimatedWidthPx) : null;
  const { proxy, thumb } = asset.derivatives;
  if (proxy) {
    if (estimatedWidth && estimatedWidth > proxy.width * 2) return originalUrl;
    if (estimatedWidth && thumb && estimatedWidth <= thumb.width * 1.25) return thumb.url;
    return proxy.url;
  }
  if (thumb && estimatedWidth && estimatedWidth <= thumb.width * 1.25) return thumb.url;
  return originalUrl;
}

export const IMAGE_ASSET_DATABASE_NAME = "qadri-image-assets";
export const IMAGE_ASSET_DATABASE_VERSION = 1;
export const IMAGE_ASSET_STORE_NAME = "assets";
export const IMAGE_ASSET_ALIAS_STORE_NAME = "aliases";
export const IMAGE_ASSET_RECOVERY_STORE_NAME = "recovery";
export const IMAGE_ASSET_RECOVERY_KEY = "current";
export const FULL_HASH_BYTE_LIMIT = 64 * 1024 * 1024;
export const SAMPLE_HASH_CHUNK_BYTES = 1024 * 1024;

let imageAssetDatabasePromise = null;

export function isImageAssetPersistenceAvailable() {
  return typeof globalThis.indexedDB !== "undefined" && globalThis.indexedDB !== null;
}

function storageErrorMessage(error) {
  if (error?.name === "QuotaExceededError" || error?.name === "NS_ERROR_DOM_QUOTA_REACHED") {
    return "Browser image storage is full. Free space in this browser or save the poster to a project file, then try again.";
  }
  return error?.message || "Image storage is unavailable in this browser.";
}

function openImageAssetDatabase() {
  if (!isImageAssetPersistenceAvailable()) {
    return Promise.reject(new Error("Persistent image storage is unavailable in this browser. Save the poster to a project file instead."));
  }
  if (imageAssetDatabasePromise) return imageAssetDatabasePromise;
  imageAssetDatabasePromise = new Promise((resolve, reject) => {
    let request;
    try {
      request = globalThis.indexedDB.open(IMAGE_ASSET_DATABASE_NAME, IMAGE_ASSET_DATABASE_VERSION);
    } catch (error) {
      imageAssetDatabasePromise = null;
      reject(new Error(storageErrorMessage(error)));
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(IMAGE_ASSET_STORE_NAME)) {
        const store = database.createObjectStore(IMAGE_ASSET_STORE_NAME, { keyPath: "id" });
        store.createIndex("by-hash", "hash", { unique: false });
      }
      if (!database.objectStoreNames.contains(IMAGE_ASSET_ALIAS_STORE_NAME)) {
        database.createObjectStore(IMAGE_ASSET_ALIAS_STORE_NAME, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(IMAGE_ASSET_RECOVERY_STORE_NAME)) {
        database.createObjectStore(IMAGE_ASSET_RECOVERY_STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      imageAssetDatabasePromise = null;
      reject(new Error(`Could not open persistent image storage: ${request.error?.message || "unknown database error"}`));
    };
    request.onblocked = () => {
      imageAssetDatabasePromise = null;
      reject(new Error("Persistent image storage is blocked by another open app tab. Close other tabs and try again."));
    };
  });
  return imageAssetDatabasePromise;
}

function idbRequestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed."));
  });
}

async function idbGet(storeName, key) {
  const database = await openImageAssetDatabase();
  const transaction = database.transaction(storeName, "readonly");
  return idbRequestToPromise(transaction.objectStore(storeName).get(key));
}

async function idbGetByHash(hash) {
  const database = await openImageAssetDatabase();
  const transaction = database.transaction(IMAGE_ASSET_STORE_NAME, "readonly");
  const store = transaction.objectStore(IMAGE_ASSET_STORE_NAME);
  if (!store.indexNames?.contains?.("by-hash")) return null;
  const results = await idbRequestToPromise(store.index("by-hash").getAll(hash));
  if (!Array.isArray(results) || results.length === 0) return null;
  return results.find((record) => record?.blob) ?? null;
}

async function idbPut(storeName, value) {
  const database = await openImageAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.oncomplete = () => resolve(value);
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed."));
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction was aborted."));
    try {
      transaction.objectStore(storeName).put(value);
    } catch (error) {
      reject(error);
    }
  });
}

async function idbDelete(storeName, key) {
  const database = await openImageAssetDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.oncomplete = () => resolve(true);
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed."));
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction was aborted."));
    try {
      transaction.objectStore(storeName).delete(key);
    } catch (error) {
      reject(error);
    }
  });
}

function digestToHex(digest) {
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function computeImageAssetHash(blob, subtle = globalThis.crypto?.subtle) {
  if (!blob || typeof blob.arrayBuffer !== "function" || typeof blob.slice !== "function") return null;
  if (!subtle?.digest) return null;
  try {
    if (blob.size <= FULL_HASH_BYTE_LIMIT) {
      const digest = await subtle.digest("SHA-256", await blob.arrayBuffer());
      return `sha256:${digestToHex(digest)}`;
    }
    const sampleSize = SAMPLE_HASH_CHUNK_BYTES;
    const middleStart = Math.max(0, Math.floor(blob.size / 2 - sampleSize / 2));
    const parts = await Promise.all([
      blob.slice(0, sampleSize).arrayBuffer(),
      blob.slice(middleStart, middleStart + sampleSize).arrayBuffer(),
      blob.slice(Math.max(0, blob.size - sampleSize)).arrayBuffer(),
    ]);
    const combined = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
    let offset = 0;
    for (const part of parts) {
      combined.set(new Uint8Array(part), offset);
      offset += part.byteLength;
    }
    const digest = await subtle.digest("SHA-256", combined);
    return `sample:${blob.size}:${digestToHex(digest)}`;
  } catch {
    return null;
  }
}

export async function persistImageAsset(refOrId) {
  const asset = getImageAsset(refOrId);
  if (!asset) throw new Error("A poster image is missing from this session and cannot be saved. Reimport the image and try again.");
  try {
    const existingAlias = await idbGet(IMAGE_ASSET_ALIAS_STORE_NAME, asset.id).catch(() => null);
    if (existingAlias?.canonicalId) {
      const canonical = await idbGet(IMAGE_ASSET_STORE_NAME, existingAlias.canonicalId).catch(() => null);
      if (canonical?.blob) return { id: asset.id, canonicalId: existingAlias.canonicalId, hash: canonical.hash ?? null, deduped: true };
    }
    const existingDirect = await idbGet(IMAGE_ASSET_STORE_NAME, asset.id).catch(() => null);
    const hash = await computeImageAssetHash(asset.blob);
    if (existingDirect?.blob && (!hash || existingDirect.hash === hash)) {
      return { id: asset.id, canonicalId: asset.id, hash: hash ?? existingDirect.hash ?? null, deduped: false };
    }
    if (hash) {
      const byHash = await idbGetByHash(hash);
      if (byHash?.blob && byHash.id !== asset.id) {
        await idbPut(IMAGE_ASSET_ALIAS_STORE_NAME, { id: asset.id, canonicalId: byHash.id });
        return { id: asset.id, canonicalId: byHash.id, hash, deduped: true };
      }
    }
    const record = {
      id: asset.id,
      type: asset.type,
      size: asset.size,
      name: asset.name,
      blob: asset.blob,
      updatedAt: Date.now(),
    };
    if (hash) record.hash = hash;
    await idbPut(IMAGE_ASSET_STORE_NAME, record);
    if (existingAlias?.canonicalId && existingAlias.canonicalId !== asset.id) {
      await idbDelete(IMAGE_ASSET_ALIAS_STORE_NAME, asset.id).catch(() => {});
    }
    return { id: asset.id, canonicalId: asset.id, hash, deduped: false };
  } catch (error) {
    throw new Error(storageErrorMessage(error));
  }
}

export async function persistImageAssets(refs) {
  const results = [];
  for (const ref of refs ?? []) {
    results.push(await persistImageAsset(ref));
  }
  return results;
}

export async function persistProjectImageAssets(project) {
  const refs = collectImageRefsFromProject(project);
  await persistImageAssets(refs);
  return refs;
}

export async function loadImageAsset(refOrId) {
  const existing = getImageAsset(refOrId);
  if (existing) return existing;
  const id = imageAssetRefId(refOrId) ?? refOrId;
  if (typeof id !== "string" || !id) return null;
  let alias = null;
  try {
    alias = await idbGet(IMAGE_ASSET_ALIAS_STORE_NAME, id);
  } catch (error) {
    throw new Error(storageErrorMessage(error));
  }
  const canonicalId = alias?.canonicalId ?? id;
  let record = null;
  try {
    record = await idbGet(IMAGE_ASSET_STORE_NAME, canonicalId);
    if (!record?.blob && canonicalId !== id) record = await idbGet(IMAGE_ASSET_STORE_NAME, id);
  } catch (error) {
    throw new Error(storageErrorMessage(error));
  }
  if (!record?.blob) return null;
  return registerImageBlobWithId(id, record.blob, { name: record.name ?? null, type: record.type });
}

export async function ensureImageAssetsLoaded(refs) {
  const missing = [];
  for (const ref of refs ?? []) {
    if (getImageAsset(ref)) continue;
    const loaded = await loadImageAsset(ref);
    if (!loaded) missing.push(ref);
  }
  return missing;
}

export async function ensureProjectAssetsLoaded(project) {
  return ensureImageAssetsLoaded(collectImageRefsFromProject(project));
}

export async function writePersistedRecoveryRecord(record) {
  try {
    await idbPut(IMAGE_ASSET_RECOVERY_STORE_NAME, { key: IMAGE_ASSET_RECOVERY_KEY, record });
  } catch (error) {
    throw new Error(storageErrorMessage(error));
  }
}

export async function readPersistedRecoveryRecord() {
  try {
    const row = await idbGet(IMAGE_ASSET_RECOVERY_STORE_NAME, IMAGE_ASSET_RECOVERY_KEY);
    return row?.record ?? null;
  } catch (error) {
    throw new Error(storageErrorMessage(error));
  }
}

export async function deletePersistedRecoveryRecord() {
  try {
    await idbDelete(IMAGE_ASSET_RECOVERY_STORE_NAME, IMAGE_ASSET_RECOVERY_KEY);
  } catch (error) {
    throw new Error(storageErrorMessage(error));
  }
}

export async function getImageStorageEstimate(storage = globalThis.navigator?.storage) {
  try {
    if (!storage?.estimate) return null;
    const estimate = await storage.estimate();
    return { usage: estimate?.usage ?? 0, quota: estimate?.quota ?? 0 };
  } catch {
    return null;
  }
}

export async function requestPersistentImageStorage(storage = globalThis.navigator?.storage) {
  try {
    if (!storage?.persist) return false;
    return Boolean(await storage.persist());
  } catch {
    return false;
  }
}

export async function deletePersistedImageAsset(refOrId) {
  const id = imageAssetRefId(refOrId) ?? refOrId;
  if (typeof id !== "string" || !id) return false;
  try {
    await idbDelete(IMAGE_ASSET_ALIAS_STORE_NAME, id).catch(() => {});
    await idbDelete(IMAGE_ASSET_STORE_NAME, id);
    return true;
  } catch (error) {
    throw new Error(storageErrorMessage(error));
  }
}

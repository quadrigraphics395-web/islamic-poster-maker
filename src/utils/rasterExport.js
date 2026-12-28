export const MAX_RASTER_EXPORT_PIXELS = 200_000_000;
export const MAX_RASTER_EXPORT_DIMENSION = 32_768;
export const MAX_JPEG_DPI = 65_535;
export const MAX_PNG_DPI = Math.floor(0xffff_ffff * 0.0254);

export function calculateRasterTileBleed(objects, scaleX, scaleY, minimumBleed = 0, pageWidth = 0, pageHeight = 0, workspaceExport = false) {
  const sx = Math.max(0, Number(scaleX) || 0);
  const sy = Math.max(0, Number(scaleY) || 0);
  const maxScale = Math.max(sx, sy);
  let required = Math.max(0, Number(minimumBleed) || 0);
  if (workspaceExport) required = Math.max(required, Math.max(4, pageWidth * 0.006) * 2 + 2);

  for (const object of objects ?? []) {
    if (!object || typeof object !== "object") continue;
    if (object.type === "text") {
      if (object.shadowEnabled) {
        required = Math.max(required,
          Math.max(0, Number(object.shadowBlur) || 0) * sx * 2
          + Math.abs(Number(object.shadowOffsetX) || 0) * sx
          + Math.abs(Number(object.shadowOffsetY) || 0) * sy);
      }
      if (object.glowEnabled) required = Math.max(required, Math.max(0, Number(object.glowBlur) || 0) * sx * 2);
      if (object.strokeEnabled) required = Math.max(required, Math.max(0, Number(object.strokeWidth) || 0) * sx / 2);
    }
    if (object.type === "image") {
      const shadowScale = maxScale;
      if (object.imageShadowEnabled) {
        required = Math.max(required,
          Math.max(0, Number(object.imageShadowBlur ?? 8)) * shadowScale * 2
          + Math.abs(Number(object.imageShadowOffsetX ?? 2)) * sx
          + Math.abs(Number(object.imageShadowOffsetY ?? 3)) * sy);
      }
      if (object.imageOutlineEnabled) required = Math.max(required, Math.max(0, Number(object.imageOutlineWidth ?? 2)) * shadowScale + 2);
      const filterBlur = Math.max(0, Number(object.imageFilters?.blur) || 0);
      required = Math.max(required, filterBlur * 2 + 2);
    }
    if (object.type === "shape") {
      const objectWidth = Math.max(0, Number(object.width ?? 38)) / 100 * pageWidth;
      const objectHeight = Math.max(0, Number(object.height ?? 38)) / 100 * pageHeight;
      const maxStroke = Math.max(
        object.strokeEnabled ? Number(object.strokeWidth) || 1 : 0,
        object.effectStrokeEnabled ? Number(object.effectStrokeWidth) || 2 : 0,
      );
      if (maxStroke > 0) required = Math.max(required, Math.max(objectWidth, objectHeight) * maxStroke / 100 / 2 + 2);
    }
  }
  return Math.ceil(required);
}

const unitToInches = (value, unit) => {
  if (unit === "in") return value;
  if (unit === "mm") return value / 25.4;
  if (unit === "cm") return value / 2.54;
  if (unit === "px") return value / 96;
  return NaN;
};

const inchesToUnit = (value, unit) => {
  if (unit === "in") return value;
  if (unit === "mm") return value * 25.4;
  if (unit === "cm") return value * 2.54;
  if (unit === "px") return value * 96;
  return NaN;
};

export function calculateRasterDimensions({ width, height, unit = "in", dpi, format = "png", maxPixels = MAX_RASTER_EXPORT_PIXELS, maxDimension = MAX_RASTER_EXPORT_DIMENSION }) {
  const widthIn = unitToInches(Number(width), unit);
  const heightIn = unitToInches(Number(height), unit);
  const resolution = Number(dpi);
  if (![widthIn, heightIn, resolution].every(Number.isFinite) || widthIn <= 0 || heightIn <= 0 || resolution <= 0 || !Number.isInteger(resolution)) {
    throw new Error("Enter positive dimensions and a positive whole-number DPI value.");
  }
  if (String(format).toLowerCase() === "jpg" && resolution > MAX_JPEG_DPI) throw new Error(`JPEG resolution must be ${MAX_JPEG_DPI.toLocaleString("en-US")} DPI or lower because JFIF metadata cannot store a higher density.`);
  if (String(format).toLowerCase() === "png" && resolution > MAX_PNG_DPI) throw new Error(`PNG resolution must be ${MAX_PNG_DPI.toLocaleString("en-US")} DPI or lower because pHYs metadata cannot store a higher density.`);
  const pixelWidth = Math.round(widthIn * resolution);
  const pixelHeight = Math.round(heightIn * resolution);
  if (pixelWidth < 1 || pixelHeight < 1 || pixelWidth > maxDimension || pixelHeight > maxDimension || pixelWidth * pixelHeight > maxPixels) {
    const requestedPixels = pixelWidth * pixelHeight;
    const tooManyPixels = requestedPixels > maxPixels;
    const tooWide = pixelWidth > maxDimension;
    const tooTall = pixelHeight > maxDimension;
    const reason = [tooManyPixels ? `${requestedPixels.toLocaleString("en-US")} pixels exceeds the ${maxPixels.toLocaleString("en-US")} pixel memory guard` : "", tooWide || tooTall ? `a ${maxDimension.toLocaleString("en-US")} px per-side limit` : ""].filter(Boolean).join(" and ");
    throw new Error(`Requested output is ${pixelWidth.toLocaleString("en-US")} × ${pixelHeight.toLocaleString("en-US")} px at ${resolution} DPI. This exceeds the safe ${maxPixels.toLocaleString("en-US")} pixel / ${maxDimension.toLocaleString("en-US")} px per-side limit for the tiled raster pipeline; ${reason}.`);
  }
  return { pixelWidth, pixelHeight, widthIn, heightIn, dpi: resolution };
}

export function convertPhysicalDimension(value, fromUnit, toUnit) {
  const inches = unitToInches(Number(value), fromUnit);
  if (!Number.isFinite(inches)) throw new Error("Unsupported physical unit.");
  return inchesToUnit(inches, toUnit);
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function uint32(value) {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

export function addPngResolutionMetadata(input, dpi) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || !signature.every((byte, index) => bytes[index] === byte)) throw new Error("Invalid PNG data.");
  const ppm = Math.round(Number(dpi) / 0.0254);
  if (!Number.isFinite(ppm) || ppm < 1 || ppm > 0xffffffff) throw new Error("PNG pHYs resolution metadata is outside its supported range.");
  const type = new TextEncoder().encode("pHYs");
  const data = Uint8Array.from([...uint32(ppm), ...uint32(ppm), 1]);
  const crcInput = new Uint8Array(type.length + data.length);
  crcInput.set(type);
  crcInput.set(data, type.length);
  const chunk = Uint8Array.from([...uint32(data.length), ...crcInput, ...uint32(crc32(crcInput))]);
  const insertAt = 8 + 4 + 4 + 13 + 4;
  const result = new Uint8Array(bytes.length + chunk.length);
  result.set(bytes.subarray(0, insertAt));
  result.set(chunk, insertAt);
  result.set(bytes.subarray(insertAt), insertAt + chunk.length);
  return result;
}

function pngChunk(typeText, data) {
  const type = new TextEncoder().encode(typeText);
  const crcInput = new Uint8Array(type.length + data.length);
  crcInput.set(type);
  crcInput.set(data, type.length);
  return Uint8Array.from([...uint32(data.length), ...crcInput, ...uint32(crc32(crcInput))]);
}

export function addPngSrgbMetadata(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || !signature.every((byte, index) => bytes[index] === byte) || new TextDecoder().decode(bytes.subarray(12, 16)) !== "IHDR") {
    throw new Error("Invalid PNG data.");
  }
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0);
    const type = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8));
    if (type === "sRGB" || type === "iCCP") return bytes;
    if (type === "IDAT" || type === "IEND" || offset + 12 + length > bytes.length) break;
    offset += 12 + length;
  }
  const chunk = pngChunk("sRGB", Uint8Array.of(0));
  const insertAt = 33;
  const result = new Uint8Array(bytes.length + chunk.length);
  result.set(bytes.subarray(0, insertAt));
  result.set(chunk, insertAt);
  result.set(bytes.subarray(insertAt), insertAt + chunk.length);
  return result;
}

export function addJpegIccProfile(input, profileInput) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const profile = profileInput instanceof Uint8Array ? profileInput : new Uint8Array(profileInput);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("Invalid JPEG data.");
  if (profile.length < 128 || profile.length > 255 * (65533 - 14)) throw new Error("The ICC profile is outside JPEG's supported embedding size.");
  const header = new TextEncoder().encode("ICC_PROFILE\0");
  const chunkSize = 65519;
  const count = Math.ceil(profile.length / chunkSize);
  const chunks = [];
  for (let index = 0; index < count; index += 1) {
    const part = profile.subarray(index * chunkSize, Math.min(profile.length, (index + 1) * chunkSize));
    const segmentLength = part.length + 16;
    const chunk = new Uint8Array(part.length + 18);
    chunk.set([0xff, 0xe2, segmentLength >> 8, segmentLength & 255], 0);
    chunk.set(header, 4);
    chunk[16] = index + 1;
    chunk[17] = count;
    chunk.set(part, 18);
    chunks.push(chunk);
  }
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(bytes.length + total);
  result.set(bytes.subarray(0, 2), 0);
  let offset = 2;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  result.set(bytes.subarray(2), offset);
  return result;
}

export function addJpegResolutionMetadata(input, dpi) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const resolution = Number(dpi);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || !Number.isInteger(resolution) || resolution < 1 || resolution > MAX_JPEG_DPI) throw new Error(`JPEG JFIF resolution metadata supports whole-number values from 1 to ${MAX_JPEG_DPI.toLocaleString("en-US")} DPI.`);
  const app0 = Uint8Array.from([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, resolution >> 8, resolution & 255, resolution >> 8, resolution & 255, 0, 0]);
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) break;
    if (marker === 0xe0 && length >= 16 && bytes[offset + 4] === 0x4a && bytes[offset + 5] === 0x46 && bytes[offset + 6] === 0x49 && bytes[offset + 7] === 0x46 && bytes[offset + 8] === 0) {
      const result = bytes.slice();
      result[offset + 11] = 1;
      result[offset + 12] = resolution >> 8;
      result[offset + 13] = resolution & 255;
      result[offset + 14] = resolution >> 8;
      result[offset + 15] = resolution & 255;
      return result;
    }
    offset += length + 2;
  }
  const result = new Uint8Array(bytes.length + app0.length);
  result.set(bytes.subarray(0, 2));
  result.set(app0, 2);
  result.set(bytes.subarray(2), 2 + app0.length);
  return result;
}

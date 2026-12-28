import instantiateLcms from "lcms-wasm";
import lcmsWasmUrl from "lcms-wasm/dist/lcms.wasm?url";
import { cmsFLAGS_BLACKPOINTCOMPENSATION, cmsFLAGS_HIGHRESPRECALC, cmsFLAGS_SOFTPROOFING, INTENT_ABSOLUTE_COLORIMETRIC, INTENT_PERCEPTUAL, INTENT_RELATIVE_COLORIMETRIC, INTENT_SATURATION } from "lcms-wasm/dist/lcms.js";
import { initCompressSimple, JCS_CMYK, loadModule, writeRowsSimple } from "wasm-mozjpeg";
import mozjpegWasmUrl from "wasm-mozjpeg/mozjpeg.wasm?url";

const intents = { perceptual: INTENT_PERCEPTUAL, relative: INTENT_RELATIVE_COLORIMETRIC, saturation: INTENT_SATURATION, absolute: INTENT_ABSOLUTE_COLORIMETRIC };
let lcms;
let sourceProfile;
let mozjpegPromise;

async function getMozjpeg() {
  if (!mozjpegPromise) {
    mozjpegPromise = loadModule(async (imports) => {
      const response = await fetch(mozjpegWasmUrl);
      if (!response.ok) throw new Error("The CMYK JPEG encoder could not be loaded.");
      return WebAssembly.instantiate(await response.arrayBuffer(), imports);
    }, { onStdout: () => {}, onStderr: () => {} });
  }
  return mozjpegPromise;
}

function openProfile(bytes) {
  const profileBytes = new Uint8Array(bytes);
  const profile = lcms.cmsOpenProfileFromMem(profileBytes, profileBytes.byteLength);
  if (!profile) throw new Error("LittleCMS could not read the selected ICC profile.");
  if (lcms.cmsGetColorSpaceASCII(profile) !== "CMYK") {
    lcms.cmsCloseProfile(profile);
    throw new Error("Choose a valid CMYK output ICC profile.");
  }
  return profile;
}

function makeRgbBytes(rgba, pixelCount) {
  if (rgba.length !== pixelCount * 4) throw new Error("The rendered raster buffer has invalid dimensions.");
  const rgb = new Uint8Array(pixelCount * 3);
  for (let pixel = 0, from = 0, to = 0; pixel < pixelCount; pixel += 1, from += 4, to += 3) {
    const alpha = rgba[from + 3] / 255;
    if (alpha !== 1) throw new Error("CMYK JPEG requires an opaque raster. Enable a matte background and retry.");
    rgb[to] = rgba[from];
    rgb[to + 1] = rgba[from + 1];
    rgb[to + 2] = rgba[from + 2];
  }
  return rgb;
}

async function transformPixels({ bytes, pixels, width, height, renderingIntent, blackPointCompensation, proof }) {
  const profile = openProfile(bytes);
  const count = width * height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || pixels.length !== count * 4) {
    lcms.cmsCloseProfile(profile);
    throw new Error("The rendered raster buffer has invalid dimensions.");
  }
  let handle;
  try {
    const rgbBytes = makeRgbBytes(pixels, count);
    const rgbFormat = lcms.cmsFormatterForColorspaceOfProfile(sourceProfile, 1, false);
    const useBlackPointCompensation = blackPointCompensation && renderingIntent !== "absolute";
    const flags = cmsFLAGS_HIGHRESPRECALC | (useBlackPointCompensation ? cmsFLAGS_BLACKPOINTCOMPENSATION : 0);
    if (proof) handle = lcms.cmsCreateProofingTransform(sourceProfile, rgbFormat, sourceProfile, rgbFormat, profile, intents[renderingIntent] ?? INTENT_RELATIVE_COLORIMETRIC, intents[renderingIntent] ?? INTENT_RELATIVE_COLORIMETRIC, flags | cmsFLAGS_SOFTPROOFING);
    else {
      const cmykFormat = lcms.cmsFormatterForColorspaceOfProfile(profile, 1, false);
      handle = lcms.cmsCreateTransform(sourceProfile, rgbFormat, profile, cmykFormat, intents[renderingIntent] ?? INTENT_RELATIVE_COLORIMETRIC, flags);
    }
    if (!handle) throw new Error("LittleCMS could not create the requested ICC color transform.");
    return lcms.cmsDoTransform(handle, rgbBytes, count);
  } finally {
    if (handle) lcms.cmsDeleteTransform(handle);
    lcms.cmsCloseProfile(profile);
  }
}

async function transformCmykStrip({ bytes, rgb, renderingIntent, blackPointCompensation }) {
  const profile = openProfile(bytes);
  let handle;
  try {
    const rgbFormat = lcms.cmsFormatterForColorspaceOfProfile(sourceProfile, 1, false);
    const useBlackPointCompensation = blackPointCompensation && renderingIntent !== "absolute";
    const flags = cmsFLAGS_HIGHRESPRECALC | (useBlackPointCompensation ? cmsFLAGS_BLACKPOINTCOMPENSATION : 0);
    const cmykFormat = lcms.cmsFormatterForColorspaceOfProfile(profile, 1, false);
    handle = lcms.cmsCreateTransform(sourceProfile, rgbFormat, profile, cmykFormat, intents[renderingIntent] ?? INTENT_RELATIVE_COLORIMETRIC, flags);
    if (!handle) throw new Error("LittleCMS could not create the requested ICC color transform.");
    const cmyk = lcms.cmsDoTransform(handle, rgb, rgb.length / 3);
    // Adobe-marked CMYK JPEG stores inverted samples; keep LittleCMS values in standard CMYK until this boundary.
    for (let index = 0; index < cmyk.length; index += 1) cmyk[index] = 255 - cmyk[index];
    // Copy out of the LittleCMS wasm-backed view before transferring so the postMessage response
    // cannot hang on a growable wasm memory buffer (mirrors the defensive copy used by soft-proof).
    const out = new Uint8Array(cmyk);
    return out;
  } finally {
    if (handle) lcms.cmsDeleteTransform(handle);
    lcms.cmsCloseProfile(profile);
  }
}

self.onmessage = async ({ data }) => {
  const { id, type, payload = {} } = data;
  try {
    if (type === "init") {
      lcms = await instantiateLcms({ locateFile: () => lcmsWasmUrl });
      sourceProfile = lcms.cmsCreate_sRGBProfile();
      if (!sourceProfile) throw new Error("LittleCMS could not create the sRGB working profile.");
      self.postMessage({ id, ok: true, result: { lcmsVersion: lcms.LCMS_VERSION ?? null } });
    } else if (type === "validate-profile") {
      if (!lcms || !sourceProfile) throw new Error("The ICC color engine is not ready.");
      const profile = openProfile(payload.bytes);
      lcms.cmsCloseProfile(profile);
      self.postMessage({ id, ok: true, result: { colorSpace: "CMYK" } });
    } else if (type === "soft-proof") {
      if (!lcms || !sourceProfile) throw new Error("The ICC color engine is not ready.");
      const proofRgb = await transformPixels({ ...payload, proof: true });
      const output = new Uint8ClampedArray(payload.pixels.length);
      for (let pixel = 0, from = 0; pixel < payload.width * payload.height; pixel += 1, from += 4) {
        output[from] = proofRgb[pixel * 3];
        output[from + 1] = proofRgb[pixel * 3 + 1];
        output[from + 2] = proofRgb[pixel * 3 + 2];
        output[from + 3] = payload.pixels[from + 3];
      }
      self.postMessage({ id, ok: true, result: { pixels: output.buffer } }, [output.buffer]);
    } else if (type === "encode-cmyk-jpeg") {
      if (!lcms || !sourceProfile) throw new Error("The ICC color engine is not ready.");
      const cmyk = await transformPixels({ ...payload, proof: false });
      const cmykSamples = Array.from(cmyk.subarray(0, Math.min(cmyk.length, 32)));
      // Adobe-marked CMYK JPEG stores inverted samples; keep LittleCMS values in standard CMYK until this boundary.
      for (let index = 0; index < cmyk.length; index += 1) cmyk[index] = 255 - cmyk[index];
      const mozjpeg = await getMozjpeg();
      const channels = 4;
      const { rowBufLocation, imgChunks } = initCompressSimple(mozjpeg, payload.width, payload.height, JCS_CMYK, channels);
      mozjpeg.cinfo_set_out_color_space(JCS_CMYK);
      mozjpeg.cinfo_set_quality(Math.round(payload.quality), -1);
      mozjpeg.cinfo_set_optimize_coding(true);
      mozjpeg.cinfo_disable_progression();
      mozjpeg.start_compress();
      writeRowsSimple(mozjpeg, rowBufLocation, cmyk, payload.height, payload.width * channels);
      mozjpeg.finish_compress();
      const jpeg = new Uint8Array(imgChunks.reduce((total, chunk) => total + chunk.byteLength, 0));
      let offset = 0;
      for (const chunk of imgChunks) { jpeg.set(new Uint8Array(chunk), offset); offset += chunk.byteLength; }
      self.postMessage({ id, ok: true, result: { jpeg: jpeg.buffer, cmykSamples } }, [jpeg.buffer]);
    } else if (type === "transform-cmyk-strip") {
      if (!lcms || !sourceProfile) throw new Error("The ICC color engine is not ready.");
      if (!payload.rgb || payload.rgb.length % 3 !== 0) throw new Error("The CMYK strip raster buffer has invalid dimensions.");
      const cmyk = await transformCmykStrip({
        bytes: payload.bytes,
        rgb: payload.rgb,
        renderingIntent: payload.renderingIntent,
        blackPointCompensation: payload.blackPointCompensation,
      });
      self.postMessage({ id, ok: true, result: { cmyk: cmyk.buffer } }, [cmyk.buffer]);
    } else throw new Error(`Unknown CMYK raster request: ${type}`);
  } catch (error) { self.postMessage({ id, ok: false, error: error.message || String(error) }); }
};

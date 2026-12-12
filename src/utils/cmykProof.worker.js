import instantiate from "lcms-wasm";
import wasmUrl from "lcms-wasm/dist/lcms.wasm?url";
import {
  INTENT_PERCEPTUAL, INTENT_RELATIVE_COLORIMETRIC, INTENT_SATURATION, INTENT_ABSOLUTE_COLORIMETRIC,
  cmsFLAGS_BLACKPOINTCOMPENSATION, cmsFLAGS_HIGHRESPRECALC, cmsFLAGS_SOFTPROOFING,
  cmsInfoDescription,
} from "lcms-wasm/dist/lcms.js";

const intents = { perceptual: INTENT_PERCEPTUAL, relative: INTENT_RELATIVE_COLORIMETRIC, saturation: INTENT_SATURATION, absolute: INTENT_ABSOLUTE_COLORIMETRIC };
const MAX_TRANSFORMS = 4;
const MAX_NATIVE_PROFILES = 3;
let lcms;
let sourceProfile;
let proofProfile;
let profileName = "";
const transforms = new Map();
const nativeProfiles = new Map();

function closeTransforms() {
  for (const transform of transforms.values()) lcms.cmsDeleteTransform(transform.handle);
  transforms.clear();
}

function disposeProfiles() {
  closeTransforms();
  if (sourceProfile) lcms.cmsCloseProfile(sourceProfile);
  if (proofProfile) lcms.cmsCloseProfile(proofProfile);
  for (const handle of nativeProfiles.values()) lcms.cmsCloseProfile(handle);
  nativeProfiles.clear();
  sourceProfile = null;
  proofProfile = null;
}

function getNativeProfile(profileId, bytes) {
  if (nativeProfiles.has(profileId)) {
    const handle = nativeProfiles.get(profileId);
    nativeProfiles.delete(profileId);
    nativeProfiles.set(profileId, handle);
    return handle;
  }
  const handle = openPrinterProfile(bytes);
  nativeProfiles.set(profileId, handle);
  if (nativeProfiles.size > MAX_NATIVE_PROFILES) {
    const [oldestId, oldestHandle] = nativeProfiles.entries().next().value;
    for (const [key, transform] of transforms) {
      if (key.startsWith(`native:${oldestId}:`)) {
        lcms.cmsDeleteTransform(transform.handle);
        transforms.delete(key);
      }
    }
    lcms.cmsCloseProfile(oldestHandle);
    nativeProfiles.delete(oldestId);
  }
  return handle;
}

function getNativeTransform({ profileId, renderingIntent, blackPointCompensation }) {
  const key = ["native", profileId, renderingIntent, Boolean(blackPointCompensation)].join(":");
  if (transforms.has(key)) {
    const cached = transforms.get(key);
    transforms.delete(key);
    transforms.set(key, cached);
    return { ...cached, cached: true };
  }
  const profileHandle = nativeProfiles.get(profileId);
  const flags = cmsFLAGS_HIGHRESPRECALC | (blackPointCompensation ? cmsFLAGS_BLACKPOINTCOMPENSATION : 0);
  const cmykFormat = lcms.cmsFormatterForColorspaceOfProfile(profileHandle, 1, false);
  const rgbFormat = lcms.cmsFormatterForColorspaceOfProfile(sourceProfile, 1, false);
  const handle = lcms.cmsCreateTransform(profileHandle, cmykFormat, sourceProfile, rgbFormat, intents[renderingIntent], flags);
  if (!handle) throw new Error("LittleCMS could not create the CMYK display transform.");
  const result = { handle, cached: false };
  transforms.set(key, result);
  if (transforms.size > MAX_TRANSFORMS) {
    const oldest = transforms.keys().next().value;
    lcms.cmsDeleteTransform(transforms.get(oldest).handle);
    transforms.delete(oldest);
  }
  return result;
}

function openPrinterProfile(bytes) {
  const handle = lcms.cmsOpenProfileFromMem(new Uint8Array(bytes), bytes.byteLength);
  if (!handle) throw new Error("LittleCMS could not read this ICC profile.");
  if (lcms.cmsGetColorSpaceASCII(handle) !== "CMYK") {
    lcms.cmsCloseProfile(handle);
    throw new Error("Choose a CMYK output ICC profile.");
  }
  return handle;
}

function getTransform({ profileId, renderingIntent, proofingIntent, blackPointCompensation }) {
  const key = ["sRGB", profileId, renderingIntent, proofingIntent, Boolean(blackPointCompensation)].join(":");
  if (transforms.has(key)) {
    const cached = transforms.get(key);
    transforms.delete(key);
    transforms.set(key, cached);
    return { ...cached, cached: true };
  }
  const flags = cmsFLAGS_SOFTPROOFING | cmsFLAGS_HIGHRESPRECALC | (blackPointCompensation ? cmsFLAGS_BLACKPOINTCOMPENSATION : 0);
  const rgbFormat = lcms.cmsFormatterForColorspaceOfProfile(sourceProfile, 1, false);
  const outputFormat = lcms.cmsFormatterForColorspaceOfProfile(sourceProfile, 1, false);
  const handle = lcms.cmsCreateProofingTransform(sourceProfile, rgbFormat, sourceProfile, outputFormat, proofProfile, intents[renderingIntent], intents[proofingIntent], flags);
  if (!handle) throw new Error("LittleCMS could not create the ICC proofing transform.");
  const result = { handle, cached: false };
  transforms.set(key, result);
  if (transforms.size > MAX_TRANSFORMS) {
    const oldest = transforms.keys().next().value;
    lcms.cmsDeleteTransform(transforms.get(oldest).handle);
    transforms.delete(oldest);
  }
  return result;
}

self.onmessage = async ({ data }) => {
  const { id, type, payload = {} } = data;
  try {
    if (type === "init") {
      const start = performance.now();
      lcms = await instantiate({ locateFile: () => wasmUrl });
      const initializedMs = performance.now() - start;
      self.postMessage({ id, ok: true, result: { initializedMs, lcmsVersion: lcms._cmsGetEncodedCMMversion?.() ?? "LittleCMS WASM" } });
    } else if (type === "set-profile") {
      if (!lcms) throw new Error("LittleCMS is not initialized.");
      const next = openPrinterProfile(payload.bytes);
      disposeProfiles();
      proofProfile = next;
      sourceProfile = lcms.cmsCreate_sRGBProfile();
      if (!sourceProfile) throw new Error("LittleCMS could not create the sRGB source profile.");
      profileName = lcms.cmsGetProfileInfoASCII(proofProfile, cmsInfoDescription, "en", "US") || payload.name || "CMYK profile";
      self.postMessage({ id, ok: true, result: { name: profileName, lcmsVersion: lcms.LCMS_VERSION ?? null } });
    } else if (type === "proof") {
      if (!proofProfile || !sourceProfile) throw new Error("Load a CMYK profile before enabling soft proof.");
      const started = performance.now();
      const { handle, cached } = getTransform(payload.options);
      const values = lcms.cmsDoTransform(handle, new Uint8Array(payload.rgb), payload.keys.length);
      const colors = {};
      for (let i = 0; i < payload.keys.length; i += 1) {
        const rgb = values.slice(i * 3, i * 3 + 3);
        colors[payload.keys[i]] = `#${[...rgb].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      }
      self.postMessage({ id, ok: true, result: { colors, elapsedMs: performance.now() - started, cached, cacheSize: transforms.size, profileName } });
    } else if (type === "cmyk-to-rgb") {
      if (!lcms || !sourceProfile) throw new Error("Load a CMYK profile before converting native CMYK colors.");
      const started = performance.now();
      const colors = {};
      let allCached = true;
      for (const group of payload.groups ?? []) {
        if (!group.profileId || !group.bytes || !Array.isArray(group.values) || !group.values.length) continue;
        getNativeProfile(group.profileId, group.bytes);
        const { handle, cached } = getNativeTransform({ profileId: group.profileId, renderingIntent: payload.options?.renderingIntent, blackPointCompensation: payload.options?.blackPointCompensation });
        if (!cached) allCached = false;
        const input = new Uint8Array(group.values.length * 4);
        group.values.forEach((value, index) => {
          input[index * 4] = Math.round((value.c / 100) * 255);
          input[index * 4 + 1] = Math.round((value.m / 100) * 255);
          input[index * 4 + 2] = Math.round((value.y / 100) * 255);
          input[index * 4 + 3] = Math.round((value.k / 100) * 255);
        });
        const values = lcms.cmsDoTransform(handle, input, group.values.length);
        group.values.forEach((value, index) => {
          const rgb = values.slice(index * 3, index * 3 + 3);
          colors[value.key] = `#${[...rgb].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
        });
      }
      self.postMessage({ id, ok: true, result: { colors, elapsedMs: performance.now() - started, cached: allCached, cacheSize: transforms.size } });
    } else if (type === "dispose") {
      if (lcms) disposeProfiles();
      self.postMessage({ id, ok: true, result: {} });
    } else throw new Error(`Unknown color worker request: ${type}`);
  } catch (error) { self.postMessage({ id, ok: false, error: error.message || String(error) }); }
};

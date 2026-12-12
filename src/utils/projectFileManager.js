import { getImageAsset, isImageAssetRef } from "./imageAssetStore.js";

export const PROJECT_FILE_FORMAT = "qadri-poster-maker-project";
export const PROJECT_FILE_VERSION = 1;
export const PROJECT_FILE_EXTENSION = ".qpm";
export const PROJECT_FILE_BASE64_SLICE_BYTES = 3 * 1024 * 1024;

export function serializeProjectFile(project) {
  return JSON.stringify({ format: PROJECT_FILE_FORMAT, formatVersion: PROJECT_FILE_VERSION, project }, null, 2);
}

function cloneProjectForFile(project) {
  if (globalThis.structuredClone) {
    try {
      return structuredClone(project);
    } catch {
    }
  }
  return JSON.parse(JSON.stringify(project));
}

export function dedupeCurrentPageInProject(project) {
  const cloned = cloneProjectForFile(project);
  if (!cloned || typeof cloned !== "object" || !Array.isArray(cloned.pages) || cloned.pages.length === 0) return cloned;
  const currentPageId = cloned.currentPageId ?? cloned.pages[0]?.id;
  if (currentPageId == null) return cloned;
  cloned.pages = cloned.pages.map((page) => (
    String(page?.id) === String(currentPageId) ? { ...page, objects: [] } : page
  ));
  return cloned;
}

async function blobSliceToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function writeJsonValue(value, writeChunk) {
  if (value === null) {
    await writeChunk("null");
    return;
  }
  if (typeof value === "string") {
    if (isImageAssetRef(value)) {
      const asset = getImageAsset(value);
      if (!asset?.blob) {
        throw new Error("A poster image is missing from this session and cannot be saved to a project file. Reimport the image and try again.");
      }
      const mimeType = asset.blob.type || asset.type || "application/octet-stream";
      await writeChunk(`"data:${mimeType};base64,`);
      const sliceSize = PROJECT_FILE_BASE64_SLICE_BYTES;
      for (let offset = 0; offset < asset.blob.size; offset += sliceSize) {
        await writeChunk(await blobSliceToBase64(asset.blob.slice(offset, offset + sliceSize)));
      }
      await writeChunk('"');
      return;
    }
    await writeChunk(JSON.stringify(value));
    return;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    await writeChunk(JSON.stringify(value) ?? "null");
    return;
  }
  if (Array.isArray(value)) {
    await writeChunk("[");
    for (let index = 0; index < value.length; index += 1) {
      if (index > 0) await writeChunk(",");
      await writeJsonValue(value[index] ?? null, writeChunk);
    }
    await writeChunk("]");
    return;
  }
  if (typeof value === "object") {
    await writeChunk("{");
    let first = true;
    for (const [key, entryValue] of Object.entries(value)) {
      if (entryValue === undefined || typeof entryValue === "function" || typeof entryValue === "symbol") continue;
      if (!first) await writeChunk(",");
      first = false;
      await writeChunk(`${JSON.stringify(key)}:`);
      await writeJsonValue(entryValue, writeChunk);
    }
    await writeChunk("}");
    return;
  }
  await writeChunk("null");
}

export async function writeProjectJsonWithAssets(project, writeChunk) {
  if (typeof writeChunk !== "function") throw new Error("Project file streaming is unavailable in this browser.");
  await writeJsonValue(dedupeCurrentPageInProject(project), writeChunk);
}

export async function writeProjectFileWithAssets(project, writeChunk) {
  if (typeof writeChunk !== "function") throw new Error("Project file streaming is unavailable in this browser.");
  await writeChunk(`{"format":${JSON.stringify(PROJECT_FILE_FORMAT)},"formatVersion":${PROJECT_FILE_VERSION},"project":`);
  await writeProjectJsonWithAssets(project, writeChunk);
  await writeChunk("}");
}

export async function collectProjectFileBlob(project) {
  const parts = [];
  await writeProjectFileWithAssets(project, async (chunk) => {
    parts.push(chunk);
  });
  return new Blob(parts, { type: "application/vnd.qadri.poster-project+json" });
}

export async function collectProjectJsonBlob(project) {
  const parts = [];
  await writeProjectJsonWithAssets(project, async (chunk) => {
    parts.push(chunk);
  });
  return new Blob(parts, { type: "application/json" });
}

export function parseProjectFile(contents) {
  let parsed;
  try { parsed = JSON.parse(contents); }
  catch { throw new Error("This project file is not valid JSON or may be corrupted."); }
  const project = parsed?.format === PROJECT_FILE_FORMAT ? parsed.project : parsed;
  if (!project || typeof project !== "object" || Array.isArray(project)) throw new Error("This file does not contain a valid editable project.");
  if (parsed?.format === PROJECT_FILE_FORMAT && parsed.formatVersion !== PROJECT_FILE_VERSION) throw new Error("This QPM project was created by an unsupported file format version.");
  if ((!Array.isArray(project.objects) && !Array.isArray(project.pages))
    || (project.objects != null && !Array.isArray(project.objects))
    || (project.pages != null && (!Array.isArray(project.pages) || project.pages.some((page) => !page || !Array.isArray(page.objects))))) {
    throw new Error("This file is missing valid poster objects or pages and was not opened.");
  }
  return project;
}

export function suggestedProjectFileName(name = "qadri-poster") {
  const safe = String(name || "qadri-poster").trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/[. ]+$/g, "").slice(0, 100) || "qadri-poster";
  return safe.toLowerCase().endsWith(PROJECT_FILE_EXTENSION) ? safe : `${safe}${PROJECT_FILE_EXTENSION}`;
}

export async function chooseProjectSaveHandle(platform = globalThis, fileName = "qadri-poster.qpm") {
  if (typeof platform.showSaveFilePicker !== "function") return null;
  return platform.showSaveFilePicker({
    suggestedName: suggestedProjectFileName(fileName),
    types: [{ description: "Qadri Poster Maker project", accept: { "application/json": [".qpm"] } }],
  });
}

export async function chooseProjectOpenFile(platform = globalThis) {
  if (typeof platform.showOpenFilePicker !== "function") return null;
  const [handle] = await platform.showOpenFilePicker({
    multiple: false,
    types: [{ description: "Qadri Poster Maker project", accept: { "application/json": [".qpm", ".json"] } }],
  });
  return { handle, file: await handle.getFile() };
}

export async function openProjectFileWritable(handle) {
  if (!handle || typeof handle.createWritable !== "function") throw new Error("The selected project file is unavailable. Choose Save As to select it again.");
  if (typeof handle.queryPermission === "function") {
    let permission = await handle.queryPermission({ mode: "readwrite" });
    if (permission !== "granted" && typeof handle.requestPermission === "function") permission = await handle.requestPermission({ mode: "readwrite" });
    if (permission !== "granted") throw new Error("Permission to save this file was not granted. Choose Save As to select a file again.");
  }
  return handle.createWritable();
}

export async function writeProjectFileHandle(handle, contents) {
  const writable = await openProjectFileWritable(handle);
  try {
    await writable.write(contents);
    await writable.close();
  } catch (error) {
    await writable.abort?.().catch?.(() => {});
    throw new Error(`The project file could not be saved: ${error.message || "write failed"}`);
  }
}

export async function writeProjectFileWithAssetsToHandle(handle, project) {
  const writable = await openProjectFileWritable(handle);
  try {
    await writeProjectFileWithAssets(project, async (chunk) => {
      await writable.write(chunk);
    });
    await writable.close();
  } catch (error) {
    await writable.abort?.().catch?.(() => {});
    if (error?.name === "AbortError") throw error;
    throw new Error(`The project file could not be saved: ${error.message || "write failed"}`);
  }
}

export function downloadProjectBlob(blob, fileName, platform = globalThis) {
  if (!blob || !platform.document?.createElement || !platform.URL?.createObjectURL) throw new Error("This browser cannot create a project download.");
  const url = platform.URL.createObjectURL(blob);
  const link = platform.document.createElement("a");
  link.href = url;
  link.download = suggestedProjectFileName(fileName);
  link.click();
  platform.URL.revokeObjectURL(url);
  return link.download;
}

export function downloadProjectFile(contents, fileName, platform = globalThis) {
  const BlobConstructor = platform.Blob || globalThis.Blob;
  const blob = new BlobConstructor([contents], { type: "application/vnd.qadri.poster-project+json" });
  return downloadProjectBlob(blob, fileName, platform);
}

export async function readProjectFile(file) {
  if (!file || typeof file.text !== "function") throw new Error("Choose a readable .qpm or JSON project file.");
  return parseProjectFile(await file.text());
}

export function confirmProjectReplacement(hasUnsavedChanges, confirm = globalThis.confirm) {
  if (!hasUnsavedChanges) return true;
  return confirm("This poster has unsaved changes. Replace it and lose those changes?");
}

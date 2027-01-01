const DB_NAME = "qadri-icc-profiles";
const STORE_NAME = "profiles";
const DB_VERSION = 1;

function openProfileDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error("This browser does not support local ICC profile storage."));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open ICC profile storage."));
  });
}

async function withStore(mode, operation) {
  const db = await openProfileDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const request = operation(transaction.objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("ICC profile storage failed."));
      transaction.onabort = () => reject(transaction.error ?? new Error("ICC profile storage failed."));
    });
  } finally { db.close(); }
}

export async function saveIccProfile(file, { isDefault = false } = {}) {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength < 128 || bytes.byteLength > 32 * 1024 * 1024) throw new Error("Choose an ICC profile between 128 bytes and 32 MB.");
  const header = new Uint8Array(bytes, 0, 128);
  const ascii = (from, to) => String.fromCharCode(...header.subarray(from, to));
  if (ascii(36, 40) !== "acsp") throw new Error("This file is not an ICC profile.");
  if (ascii(16, 20) !== "CMYK") throw new Error("Choose a CMYK output ICC profile.");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const id = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const existing = await readIccProfile(id);
  const profile = { ...existing, id, name: file.name || "ICC profile", bytes };
  if (isDefault) profile.isDefault = true;
  await withStore("readwrite", (store) => store.put(profile));
  return { id, name: profile.name, isDefault: Boolean(profile.isDefault) };
}

export async function readIccProfile(id) {
  if (!id) return null;
  return (await withStore("readonly", (store) => store.get(id))) ?? null;
}

export async function listIccProfiles() {
  return (await withStore("readonly", (store) => store.getAll())).map(({ id, name, isDefault }) => ({ id, name, isDefault: Boolean(isDefault) }));
}

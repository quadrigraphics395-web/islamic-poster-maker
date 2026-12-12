import {
  deletePersistedRecoveryRecord,
  materializeProjectDataUrls,
  persistProjectImageAssets,
  readPersistedRecoveryRecord,
  writePersistedRecoveryRecord,
} from "./imageAssetStore.js";
import { dedupeCurrentPageInProject } from "./projectFileManager.js";

export const PROJECT_RECOVERY_KEY = "qadri-poster-maker.recovery.v1";

let recoveryWriteQueue = Promise.resolve();
let recoveryReadInFlight = null;

function getDefaultLegacyStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function resolveLegacyStorage(options) {
  if (options && typeof options.getItem === "function") return options;
  return options?.legacyStorage ?? options?.storage ?? getDefaultLegacyStorage();
}

function normalizeRecoveryRecord(record) {
  if (!record || record.version !== 1 || !record.project || typeof record.project !== "object" || Array.isArray(record.project)) {
    throw new Error("The local recovery copy has an unsupported format. Your saved projects were left untouched.");
  }
  const savedAtRaw = record.savedAt ?? record.updatedAt;
  const savedAt = Number.isFinite(Number(savedAtRaw)) && Number(savedAtRaw) > 0 ? Number(savedAtRaw) : Date.now();
  return {
    version: 1,
    savedAt,
    updatedAt: savedAt,
    fileHandleKey: record.fileHandleKey ?? null,
    project: record.project,
  };
}

function parseLegacyRecoveryRecord(value) {
  let record;
  try {
    record = JSON.parse(value);
  } catch {
    throw new Error("The local recovery copy is corrupted. Your saved projects were left untouched.");
  }
  return normalizeRecoveryRecord(record);
}

async function migrateLegacyRecoveryRecord(legacyRecord, options) {
  const persistAssets = options?.persistAssets ?? persistProjectImageAssets;
  const writePersisted = options?.writePersisted ?? writePersistedRecoveryRecord;
  const readPersisted = options?.readPersisted ?? readPersistedRecoveryRecord;
  const materialized = materializeProjectDataUrls(legacyRecord.project);
  const dedupedProject = dedupeCurrentPageInProject(materialized);
  await persistAssets(dedupedProject);
  const record = {
    version: 1,
    savedAt: legacyRecord.savedAt,
    updatedAt: legacyRecord.savedAt,
    fileHandleKey: legacyRecord.fileHandleKey ?? null,
    project: dedupedProject,
  };
  await writePersisted(record);
  const verified = await readPersisted();
  const verifiedRecord = verified ? normalizeRecoveryRecord(verified) : null;
  if (!verifiedRecord || verifiedRecord.savedAt !== record.savedAt || verifiedRecord.fileHandleKey !== record.fileHandleKey) {
    throw new Error("The local recovery copy could not be verified after migration. Your saved projects were left untouched.");
  }
  return record;
}

export function readProjectRecovery(options = {}) {
  if (recoveryReadInFlight) return recoveryReadInFlight;
  const promise = readProjectRecoveryInternal(options).finally(() => {
    if (recoveryReadInFlight === promise) recoveryReadInFlight = null;
  });
  recoveryReadInFlight = promise;
  return promise;
}

async function readProjectRecoveryInternal(options = {}) {
  const legacyStorage = resolveLegacyStorage(options);
  const readPersisted = options?.readPersisted ?? readPersistedRecoveryRecord;
  let persisted = null;
  let persistedReadError = null;
  try {
    persisted = await readPersisted();
  } catch (error) {
    persistedReadError = error;
  }
  if (persisted) {
    return normalizeRecoveryRecord(persisted);
  }

  let legacyValue = null;
  try {
    legacyValue = legacyStorage?.getItem?.(PROJECT_RECOVERY_KEY) ?? null;
  } catch {
    legacyValue = null;
  }
  if (!legacyValue) {
    if (persistedReadError) throw persistedReadError;
    return null;
  }

  const legacyRecord = parseLegacyRecoveryRecord(legacyValue);
  try {
    const migrated = await migrateLegacyRecoveryRecord(legacyRecord, options);
    try {
      legacyStorage?.removeItem?.(PROJECT_RECOVERY_KEY);
    } catch {
    }
    return migrated;
  } catch {
    return legacyRecord;
  }
}

export function writeProjectRecovery(project, options = {}) {
  const fileHandleKey = options?.fileHandleKey ?? null;
  const now = Number.isFinite(Number(options?.now)) && Number(options.now) > 0 ? Number(options.now) : Date.now();
  const persistAssets = options?.persistAssets ?? persistProjectImageAssets;
  const writePersisted = options?.writePersisted ?? writePersistedRecoveryRecord;
  const readPersisted = options?.readPersisted ?? readPersistedRecoveryRecord;

  const task = async () => {
    try {
      const dedupedProject = dedupeCurrentPageInProject(project);
      await persistAssets(dedupedProject);
      const record = {
        version: 1,
        savedAt: now,
        updatedAt: now,
        fileHandleKey,
        project: dedupedProject,
      };
      await writePersisted(record);
      const verified = await readPersisted();
      if (!verified) throw new Error("Automatic local recovery could not be verified after saving.");
      const verifiedRecord = normalizeRecoveryRecord(verified);
      if (verifiedRecord.savedAt !== now) throw new Error("Automatic local recovery could not be verified after saving.");
      return { saved: true, record };
    } catch (error) {
      const message = error?.name === "QuotaExceededError"
        ? "Automatic local recovery is full. Save this poster to a project file."
        : error?.message || "Automatic local recovery is unavailable in this browser.";
      return { saved: false, error: message };
    }
  };

  const result = recoveryWriteQueue.then(task, task);
  recoveryWriteQueue = result.catch(() => {});
  return result;
}

export async function clearProjectRecovery(options = {}) {
  const legacyStorage = resolveLegacyStorage(options);
  const deletePersisted = options?.deletePersisted ?? deletePersistedRecoveryRecord;
  try {
    await deletePersisted();
  } catch (error) {
    return { deleted: false, error: error?.message || "Local recovery could not be cleared." };
  }
  try {
    legacyStorage?.removeItem?.(PROJECT_RECOVERY_KEY);
  } catch {
  }
  return { deleted: true };
}

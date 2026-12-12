import assert from "node:assert/strict";
import test from "node:test";
import { PROJECT_RECOVERY_KEY, readProjectRecovery, writeProjectRecovery } from "./projectRecovery.js";
import { PROJECTS_STORAGE_KEY } from "./projectStorage.js";
import { clearImageAssets } from "./imageAssetStore.js";

const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo=";

function createLegacyStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

function createPersistedFake() {
  let stored = null;
  const events = [];
  return {
    events,
    getStored: () => stored,
    setStored: (record) => { stored = record; },
    persistAssets: async (project) => { events.push(["persist", project]); },
    writePersisted: async (record) => { events.push(["write", record]); stored = structuredClone(record); },
    readPersisted: async () => (stored ? structuredClone(stored) : null),
    deletePersisted: async () => { stored = null; },
  };
}

test("writeProjectRecovery dedupes the current page, persists assets first, and normalizes timestamps", async () => {
  clearImageAssets();
  const fake = createPersistedFake();
  const project = {
    objects: [{ id: "1", type: "image", src: "asset:img-1" }],
    pages: [
      { id: 1, objects: [{ id: "1", type: "image", src: "asset:img-1" }] },
      { id: 2, objects: [{ id: "2", type: "image", src: "asset:img-2" }] },
    ],
    currentPageId: 1,
  };
  const result = await writeProjectRecovery(project, {
    fileHandleKey: "current",
    now: 12345,
    persistAssets: fake.persistAssets,
    writePersisted: fake.writePersisted,
    readPersisted: fake.readPersisted,
  });
  assert.equal(result.saved, true);
  assert.deepEqual(fake.events.map(([name]) => name), ["persist", "write"]);
  const record = fake.getStored();
  assert.equal(record.version, 1);
  assert.equal(record.savedAt, 12345);
  assert.equal(record.updatedAt, 12345);
  assert.equal(record.fileHandleKey, "current");
  assert.deepEqual(record.project.pages[0].objects, []);
  assert.equal(record.project.pages[1].objects[0].src, "asset:img-2");
  assert.equal(project.pages[0].objects.length, 1);
});

test("writeProjectRecovery reports failures honestly and does not write a record", async () => {
  const fake = createPersistedFake();
  const result = await writeProjectRecovery({ objects: [] }, {
    persistAssets: async () => { throw new Error("asset storage failed"); },
    writePersisted: fake.writePersisted,
    readPersisted: fake.readPersisted,
  });
  assert.deepEqual(result, { saved: false, error: "asset storage failed" });
  assert.equal(fake.getStored(), null);

  const quotaResult = await writeProjectRecovery({ objects: [] }, {
    persistAssets: async () => {},
    writePersisted: async () => {
      const error = new Error("quota");
      error.name = "QuotaExceededError";
      throw error;
    },
    readPersisted: fake.readPersisted,
  });
  assert.deepEqual(quotaResult, { saved: false, error: "Automatic local recovery is full. Save this poster to a project file." });
});

test("writeProjectRecovery serializes overlapping writes", async () => {
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
  const events = [];
  let stored = null;
  let persistCalls = 0;
  const options = {
    persistAssets: async () => {
      persistCalls += 1;
      const call = persistCalls;
      events.push(`persist-start-${call}`);
      if (call === 1) await firstGate;
      events.push(`persist-end-${call}`);
    },
    writePersisted: async (record) => {
      events.push(`write-${record.savedAt}`);
      stored = structuredClone(record);
    },
    readPersisted: async () => (stored ? structuredClone(stored) : null),
  };
  const first = writeProjectRecovery({ objects: [] }, { ...options, now: 111 });
  const second = writeProjectRecovery({ objects: [] }, { ...options, now: 222 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(events, ["persist-start-1"]);
  releaseFirst();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(firstResult.saved, true);
  assert.equal(secondResult.saved, true);
  assert.deepEqual(events, [
    "persist-start-1",
    "persist-end-1",
    "write-111",
    "persist-start-2",
    "persist-end-2",
    "write-222",
  ]);
  assert.equal(stored.savedAt, 222);
});

test("readProjectRecovery normalizes legacy updatedAt timestamps from persisted records", async () => {
  const fake = createPersistedFake();
  fake.setStored({ version: 1, updatedAt: 42, fileHandleKey: null, project: { objects: [] } });
  const record = await readProjectRecovery({ readPersisted: fake.readPersisted, legacyStorage: createLegacyStorage() });
  assert.equal(record.savedAt, 42);
  assert.equal(record.updatedAt, 42);
});

test("readProjectRecovery migrates legacy localStorage records only after verified persistence", async () => {
  clearImageAssets();
  const fake = createPersistedFake();
  const legacyProject = {
    backgroundImage: PNG_DATA_URL,
    objects: [{ id: "1", type: "image", src: PNG_DATA_URL }],
    pages: [{ id: 1, objects: [{ id: "1", type: "image", src: PNG_DATA_URL }] }],
    currentPageId: 1,
  };
  const legacyStorage = createLegacyStorage({
    [PROJECT_RECOVERY_KEY]: JSON.stringify({ version: 1, updatedAt: 777, fileHandleKey: "current", project: legacyProject }),
  });
  const record = await readProjectRecovery({
    legacyStorage,
    readPersisted: fake.readPersisted,
    writePersisted: fake.writePersisted,
    persistAssets: fake.persistAssets,
  });
  assert.equal(record.savedAt, 777);
  assert.equal(record.updatedAt, 777);
  assert.equal(record.fileHandleKey, "current");
  assert.match(record.project.objects[0].src, /^asset:/);
  assert.deepEqual(record.project.pages[0].objects, []);
  assert.equal(legacyStorage.getItem(PROJECT_RECOVERY_KEY), null);
  assert.equal(fake.getStored().savedAt, 777);
  assert.match(fake.getStored().project.backgroundImage, /^asset:/);
});

test("failed legacy migration returns the legacy record and leaves localStorage intact for retry", async () => {
  clearImageAssets();
  const fake = createPersistedFake();
  const legacyStorage = createLegacyStorage({
    [PROJECT_RECOVERY_KEY]: JSON.stringify({
      version: 1,
      updatedAt: 888,
      fileHandleKey: null,
      project: { objects: [{ id: "1", type: "image", src: PNG_DATA_URL }] },
    }),
  });
  const record = await readProjectRecovery({
    legacyStorage,
    readPersisted: fake.readPersisted,
    writePersisted: fake.writePersisted,
    persistAssets: async () => { throw new Error("storage unavailable"); },
  });
  assert.equal(record.savedAt, 888);
  assert.equal(record.project.objects[0].src, PNG_DATA_URL);
  assert.notEqual(legacyStorage.getItem(PROJECT_RECOVERY_KEY), null);
  assert.equal(fake.getStored(), null);
});

test("corrupted legacy recovery records throw an actionable error", async () => {
  const fake = createPersistedFake();
  const legacyStorage = createLegacyStorage({ [PROJECT_RECOVERY_KEY]: "not json" });
  await assert.rejects(
    readProjectRecovery({ legacyStorage, readPersisted: fake.readPersisted }),
    /corrupted/,
  );
  const unsupported = createLegacyStorage({
    [PROJECT_RECOVERY_KEY]: JSON.stringify({ version: 99, project: { objects: [] } }),
  });
  await assert.rejects(
    readProjectRecovery({ legacyStorage: unsupported, readPersisted: fake.readPersisted }),
    /unsupported format/,
  );
});

test("automatic recovery writes a separate editable project copy and handle association without touching saved projects", async () => {
  const fake = createPersistedFake();
  const legacyStorage = createLegacyStorage({ [PROJECTS_STORAGE_KEY]: "existing saved projects" });
  const project = { objects: [{ type: "text", text: "اردو", direction: "rtl" }] };
  const result = await writeProjectRecovery(project, {
    legacyStorage,
    fileHandleKey: "current",
    now: 123,
    persistAssets: fake.persistAssets,
    writePersisted: fake.writePersisted,
    readPersisted: fake.readPersisted,
  });
  assert.equal(result.saved, true);
  assert.deepEqual(
    await readProjectRecovery({ legacyStorage, readPersisted: fake.readPersisted }),
    { version: 1, savedAt: 123, updatedAt: 123, fileHandleKey: "current", project },
  );
  assert.equal(legacyStorage.getItem(PROJECTS_STORAGE_KEY), "existing saved projects");
  assert.equal(legacyStorage.getItem(PROJECT_RECOVERY_KEY), null);
  assert.ok(fake.getStored());
});

test("corrupt legacy recovery is reported while saved projects remain untouched and new writes still succeed", async () => {
  const fake = createPersistedFake();
  const legacyStorage = createLegacyStorage({
    [PROJECT_RECOVERY_KEY]: "{",
    [PROJECTS_STORAGE_KEY]: "keep",
  });
  await assert.rejects(
    readProjectRecovery({ legacyStorage, readPersisted: fake.readPersisted }),
    /corrupted/,
  );
  const result = await writeProjectRecovery({ objects: [] }, {
    persistAssets: fake.persistAssets,
    writePersisted: fake.writePersisted,
    readPersisted: fake.readPersisted,
  });
  assert.equal(result.saved, true);
  assert.equal(legacyStorage.getItem(PROJECTS_STORAGE_KEY), "keep");
});

export const MAX_OBJECT_HISTORY_ENTRIES = 50;

export function pushHistoryEntry(entries, entry, limit = MAX_OBJECT_HISTORY_ENTRIES) {
  const next = [...entries, entry];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export function serializeObjectSnapshot(objects) {
  return JSON.stringify(objects);
}

export function restoreObjectSnapshot(snapshot) {
  return JSON.parse(snapshot);
}

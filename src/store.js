const KEY = 'which-draft';
const newest = (a, b) => a && (!b || a.updatedAt >= b.updatedAt) ? a : b;
export const upsert = (list, item) => [item, ...list.filter(old => old.id !== item.id)];
export function merge(a, b) {
  const byId = new Map(a.map(item => [item.id, item]));
  for (const item of b) byId.set(item.id, newest(byId.get(item.id), item));
  return [...byId.values()].sort((x, y) => x.updatedAt < y.updatedAt ? 1 : -1);
}

// Keeps games and draft sets in this browser. Every method survives blocked or full storage.
export function localStore(storage) {
  let state = { runs: [], sets: [] }, unsaved = false;
  // Other tabs write to the same record, so read it again before each change.
  const read = () => {
    try {
      storage ??= window.localStorage;
      const saved = JSON.parse(storage.getItem(KEY)) ?? { runs: [], sets: [] };
      if (Array.isArray(saved.runs) && Array.isArray(saved.sets)) {
        state = unsaved ? { runs: merge(state.runs, saved.runs), sets: merge(state.sets, saved.sets) } : saved;
      }
    } catch { /* Keep what this tab has. */ }
    return state;
  };
  const write = next => {
    state = next;
    try { storage.setItem(KEY, JSON.stringify(state)); unsaved = false; } catch { unsaved = true; }
    return !unsaved;
  };
  return {
    subscribe(listener) { listener(read()); return () => {}; },
    saveRun: run => write({ ...read(), runs: upsert(state.runs, run) }),
    saveSet: set => write({ ...read(), sets: upsert(state.sets, set) }),
    clear: () => write({ runs: [], sets: [] }),
  };
}

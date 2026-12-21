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
  let state = { runs: [], sets: [] };
  try {
    storage ??= window.localStorage;
    const saved = JSON.parse(storage.getItem(KEY));
    if (Array.isArray(saved?.runs) && Array.isArray(saved?.sets)) state = saved;
  } catch { /* Start empty. */ }
  const write = next => {
    state = next;
    try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
  };
  return {
    subscribe(listener) { listener(state); return () => {}; },
    saveRun: run => write({ ...state, runs: upsert(state.runs, run) }),
    saveSet: set => write({ ...state, sets: upsert(state.sets, set) }),
    clear: () => write({ runs: [], sets: [] }),
  };
}

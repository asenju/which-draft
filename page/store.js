import { localStore } from '../src/store.js';

// A published Claude artifact offers a small database, so games follow the player across devices.
// Anywhere else this behaves exactly like the browser store.
export function pageStore(claude = window.claude) {
  const local = localStore();
  const pending = new Map();
  let db = null, me = null, busy = false;
  const mine = { runs: [], sets: [] };
  // Loaded drafts can be private, so sets go in the part of the database that only this person can read.
  const place = path => path.startsWith('sets/') ? 'data/users/' + me + '/lists/' + path : path;

  const connected = (async () => {
    if (!claude?.use) return;
    const [store, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    me = await user?.id() ?? null;
    if (store && me) { db = store; flush(); }
  })().catch(() => {});

  async function flush() {
    if (busy || !db) return;
    busy = true;
    while (pending.size) {
      const [path, data] = pending.entries().next().value;
      pending.delete(path);
      try { await (data ? db.doc(place(path)).set({ ...data, by: me }) : db.doc(place(path)).delete()); } catch { /* The browser copy remains. */ }
    }
    busy = false;
  }
  function send(kind, item) {
    pending.set(kind + '/' + item.id, JSON.parse(JSON.stringify(item)));
    flush();
  }
  return {
    subscribe(listener) {
      const stops = [local.subscribe(listener)];
      let open = true;
      connected.then(() => {
        if (!open || !db) return;
        const rows = snap => snap.docs.map(doc => doc.data());
        stops.push(db.collection('runs').where('by', '==', me).onSnapshot(snap => {
          mine.runs = rows(snap).filter(run => Array.isArray(run?.rounds) && Array.isArray(run?.votes));
          listener({ runs: mine.runs, sets: [] });
        }, () => {}));
        stops.push(db.collection('data/users/' + me + '/lists/sets').onSnapshot(snap => {
          mine.sets = rows(snap).filter(set => Array.isArray(set?.tasks) && Array.isArray(set?.writers));
          listener({ runs: [], sets: mine.sets });
        }, () => {}));
      });
      return () => { open = false; stops.forEach(stop => stop()); };
    },
    saveRun(run) { const kept = local.saveRun(run); send('runs', run); return kept || Boolean(db); },
    saveSet(set) { const kept = local.saveSet(set); send('sets', set); return kept || Boolean(db); },
    clear() {
      pending.clear();
      for (const kind of ['runs', 'sets']) for (const item of mine[kind]) pending.set(kind + '/' + item.id, null);
      flush();
      return local.clear();
    },
  };
}

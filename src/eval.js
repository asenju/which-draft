import { benchmarkPrompt, words } from './grading.js';

// A set is { id, name, writers: [{ id, label }], tasks: [{ id, title, instructions, context, prompt, drafts: { writerId: text }, judge }] }.
// A run is one game on a set. Each round shows some cards, and each vote is
// { best, worst } or { tie: true } or { like: true | false }.

export const reasons = ['Clearer', 'Shorter', 'Sounds human', 'More specific', 'Less pushy'];
const LIMITS = { writers: [2, 4], tasks: 200, text: 50000 };

export function exampleSet(data) {
  return {
    id: 'examples', name: 'Sales messages',
    judgeNote: 'The AI graders were GPT 6 Astra and GPT 5.6 Sol, so a grader could favor its own writing.',
    writers: data.variants.map(({ id, label }) => ({ id, label })),
    tasks: data.cases.map(item => ({
      id: item.id, title: item.task, instructions: item.instructions, context: item.context, prompt: benchmarkPrompt(item),
      drafts: Object.fromEntries(item.outputs.map(output => [output.variantId, output.message])),
      judge: item.comparisons.map(({ id, outcome }) => {
        const { leftVariant: a, rightVariant: b } = data.summary.comparisons.find(pair => pair.id === id);
        return { a, b, pick: { left: a, right: b }[outcome] || outcome };
      }),
    })),
  };
}

// The 8 saved tasks plus the briefs that have no drafts yet. Every brief gets the same product facts.
export function sampleBriefs(data, extra) {
  const { productFacts } = data.cases[0].context;
  return [
    ...data.cases.map(item => ({ ...item, limit: item.outputs[0].mechanics.limit })),
    ...extra.map(item => { const { evidence, ...rest } = item.context; return { ...item, context: { ...rest, productFacts, evidence } }; }),
  ].map(({ id, title, task, instructions, context, limit }) => ({ id, title, task, instructions, context, limit, prompt: benchmarkPrompt({ task, instructions, context }) }));
}

export function makeSet(name, labels, items, id = crypto.randomUUID()) {
  const writers = labels.map((label, i) => ({ id: 'w' + (i + 1), label }));
  return { id, name, writers, tasks: items.map((item, i) => ({
    id: 't' + (i + 1), title: item.title || item.prompt.trim().split('\n')[0].slice(0, 120), prompt: item.prompt,
    ...(item.context && { instructions: item.instructions, context: item.context }),
    drafts: Object.fromEntries(writers.map((writer, j) => [writer.id, item.drafts[j]])),
  })) };
}

export function readSet(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  const tasks = raw?.tasks;
  if (!Array.isArray(tasks) || !tasks.length) throw new Error('This file has no “tasks” list.');
  if (tasks.length > LIMITS.tasks) throw new Error('Use at most ' + LIMITS.tasks + ' tasks.');
  const labels = Object.keys(tasks[0]?.drafts || {});
  if (labels.length < LIMITS.writers[0] || labels.length > LIMITS.writers[1]) throw new Error('Each task needs drafts from 2 to 4 writers.');
  const items = tasks.map((task, i) => {
    const drafts = task?.drafts || {};
    const where = 'Task ' + (i + 1);
    if (typeof task?.prompt !== 'string' || !task.prompt.trim()) throw new Error(where + ' has no prompt.');
    if (typeof drafts === 'string') throw new Error(where + ' needs separate drafts for each writer.');
    if (Object.keys(drafts).length !== labels.length || labels.some(label => !Object.hasOwn(drafts, label))) throw new Error(where + ' has different writers from task 1.');
    const missing = labels.find(label => typeof drafts[label] !== 'string' || !drafts[label].trim());
    if (missing) throw new Error(where + ' has no draft from ' + missing + '.');
    if ([task.prompt, ...Object.values(drafts)].some(value => value.length > LIMITS.text)) throw new Error(where + ' has a text over 50,000 characters.');
    const known = task.context && typeof task.context === 'object' && !Array.isArray(task.context) && { context: task.context, instructions: typeof task.instructions === 'string' ? task.instructions : '' };
    return { title: typeof task.title === 'string' ? task.title : '', prompt: task.prompt, ...known, drafts: labels.map(label => drafts[label]) };
  });
  return makeSet(typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 100) : 'My drafts', labels, items);
}

export const setFile = set => ({ name: set.name, tasks: set.tasks.map(task => ({
  title: task.title, prompt: task.prompt, ...(task.context && { instructions: task.instructions, context: task.context }), drafts: Object.fromEntries(set.writers.map(({ id, label }) => [label, task.drafts[id]])),
})) });

// Writers who produced the same text share one card, so nobody is asked to choose between identical drafts.
export function cardsFor(set, task) {
  const cards = [];
  for (const { id } of set.writers) {
    const text = task.drafts[id].trim();
    const same = cards.find(card => card.text === text);
    if (same) same.writers.push(id); else cards.push({ key: id, writers: [id], text });
  }
  return cards;
}

export const cardLabel = (set, task, key) => cardsFor(set, task).find(card => card.key === key).writers
  .map(id => set.writers.find(writer => writer.id === id).label).join(' and ');

const pairsOf = list => list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b]));
export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Every pass covers all tasks before a task comes back, so stopping early still samples the whole set.
export function buildRounds(set, mode, random = Math.random) {
  const queues = shuffle(set.tasks, random).map(task => {
    const keys = cardsFor(set, task).map(card => card.key);
    const shown = mode === 'keep' ? keys.map(key => [key]) : keys.length < 2 ? [] : mode === 'most' ? [keys] : pairsOf(keys);
    return shuffle(shown, random).map(cards => ({ task: task.id, cards: shuffle(cards, random) }));
  });
  const rounds = [];
  for (let pass = 0; queues.some(queue => queue.length > pass); pass++) rounds.push(...queues.flatMap(queue => queue[pass] ? [queue[pass]] : []));
  if (rounds.length < 6) return rounds;
  // Replay a few early rounds near the end with the order reversed. They measure the judge and never count as votes.
  const total = rounds.length;
  const count = Math.max(2, Math.min(5, Math.round(total / 8)));
  const picks = shuffle([...Array(Math.floor(total / 2)).keys()], random).slice(0, count).sort((a, b) => a - b);
  picks.forEach((index, i) => rounds.splice(total - (count - 1 - i) + i, 0, { ...rounds[index], cards: [...rounds[index].cards].reverse(), repeat: index }));
  return rounds;
}

export function startRun(set, mode, random) {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), setId: set.id, mode, rounds: buildRounds(set, mode, random), votes: [], startedAt: now, updatedAt: now, finishedAt: null };
}

export function minutesFor(set, mode) {
  const text = Object.fromEntries(set.tasks.map(task => [task.id, Object.fromEntries(cardsFor(set, task).map(card => [card.key, words(card.text).length]))]));
  const rounds = buildRounds(set, mode, () => 0);
  const read = rounds.reduce((sum, round) => sum + round.cards.reduce((n, key) => n + text[round.task][key], 0), 0);
  return { rounds: rounds.length, repeats: rounds.filter(round => round.repeat !== undefined).length, minutes: Math.max(1, Math.round(read / 240 + rounds.length / 20)) };
}

// Exact two-sided sign test. Ties carry no information about direction and are left out.
export function signTest(wins, losses) {
  const n = wins + losses, k = Math.max(wins, losses);
  if (!n) return 1;
  let term = 0.5 ** n, tail = 0;
  for (let i = 0; i <= n; i++) {
    if (i >= k) tail += term;
    term = term * (n - i) / (i + 1);
  }
  return Math.min(1, 2 * tail);
}

export function holm(values) {
  const order = values.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
  const out = [];
  let floor = 0;
  order.forEach(([p, i], rank) => { floor = Math.min(1, Math.max(floor, p * (values.length - rank))); out[i] = floor; });
  return out;
}

export function wilson(share, n, z = 1.96) {
  if (!n) return [0, 1];
  const middle = (share + z * z / (2 * n)) / (1 + z * z / n);
  const half = z * Math.sqrt(share * (1 - share) / n + z * z / (4 * n * n)) / (1 + z * z / n);
  return [Math.max(0, middle - half), Math.min(1, middle + half)];
}

const LEVEL = 0.05;
export const pairCount = set => set.writers.length * (set.writers.length - 1) / 2;
// Fewest wins out of n decided tasks that would count as clear, or null when even a sweep is too little evidence.
export function winsNeeded(n, pairs = 1) {
  for (let wins = Math.ceil(n / 2); wins <= n; wins++) if (signTest(wins, n - wins) * pairs < LEVEL) return wins;
  return null;
}
export function tasksNeeded(wins, losses, ties, pairs = 1) {
  const decided = wins + losses;
  if (wins === losses) return null;
  const rate = Math.max(wins, losses) / decided;
  for (let n = decided + 1; n <= 200; n++) {
    const k = Math.floor(rate * n + 1e-9);
    if (signTest(k, n - k) * pairs < LEVEL) return Math.ceil(n * (decided + ties) / decided);
  }
  return null;
}

const rank = (vote, key) => 'like' in vote ? Number(vote.like) : vote.tie ? 0 : key === vote.best ? 1 : key === vote.worst ? -1 : 0;
const sameCall = (a, b) => 'like' in a ? a.like === b.like : Boolean(a.tie) === Boolean(b.tie) && a.best === b.best && a.worst === b.worst;

// One result per pair of writers per task: 1 when a won, -1 when b won, 0 for a tie. The task is the unit of evidence.
export function pairResults(set, run) {
  const results = [];
  for (const task of set.tasks) {
    const cards = cardsFor(set, task);
    const cardOf = id => cards.find(card => card.writers.includes(id)).key;
    const played = run.rounds.map((round, i) => ({ round, vote: run.votes[i] })).filter(({ round, vote }) => vote && round.task === task.id && round.repeat === undefined);
    if (!played.length) continue;
    for (const [a, b] of pairsOf(set.writers.map(writer => writer.id))) {
      const [x, y] = [cardOf(a), cardOf(b)];
      if (x === y) { results.push({ task: task.id, a, b, result: 0, same: true }); continue; }
      let left, right, tie = false;
      if (run.mode === 'keep') {
        left = played.find(({ round }) => round.cards[0] === x)?.vote; right = played.find(({ round }) => round.cards[0] === y)?.vote;
        tie = true;
      } else {
        left = right = played.find(({ round }) => round.cards.includes(x) && round.cards.includes(y))?.vote;
        tie = Boolean(left?.tie);
      }
      if (!left || !right) continue;
      const result = Math.sign(rank(left, x) - rank(right, y));
      if (result || tie) results.push({ task: task.id, a, b, result });
    }
  }
  return results;
}

export function evaluate(set, run) {
  const results = pairResults(set, run);
  const ids = set.writers.map(writer => writer.id);
  const label = id => set.writers.find(writer => writer.id === id).label;
  const taskOf = id => set.tasks.find(task => task.id === id);
  const votes = run.rounds.map((round, i) => ({ ...round, vote: run.votes[i] })).filter(round => round.vote);
  const counted = votes.filter(round => round.repeat === undefined);

  const ranking = set.writers.map(({ id }) => {
    const perTask = set.tasks.flatMap(task => {
      if (run.mode === 'keep') {
        const key = cardsFor(set, task).find(card => card.writers.includes(id)).key;
        const seen = counted.find(round => round.task === task.id && round.cards[0] === key);
        return seen ? [Number(seen.vote.like)] : [];
      }
      const own = results.filter(item => item.task === task.id && (item.a === id || item.b === id));
      return own.length ? [own.reduce((sum, item) => sum + (1 + (item.a === id ? item.result : -item.result)) / 2, 0) / own.length] : [];
    });
    const share = perTask.length ? perTask.reduce((sum, value) => sum + value, 0) / perTask.length : 0;
    // Counting tasks, not votes, keeps the range honest when one task produces several matchups.
    const [low, high] = wilson(share, perTask.length);
    return { id, label: label(id), share, low, high, tasks: perTask.length };
  }).sort((a, b) => b.share - a.share);

  const pairs = pairsOf(ids).map(([a, b]) => {
    const own = results.filter(item => item.a === a && item.b === b);
    const wins = [own.filter(item => item.result > 0).length, own.filter(item => item.result < 0).length];
    return { a, b, labels: [label(a), label(b)], wins, ties: own.filter(item => !item.result).length, same: own.filter(item => item.same).length, p: signTest(...wins) };
  });
  holm(pairs.map(pair => pair.p)).forEach((p, i) => {
    const { wins, ties } = pairs[i];
    const leader = wins[0] === wins[1] ? null : Number(wins[1] > wins[0]);
    Object.assign(pairs[i], { adjusted: p, leader, clear: p < LEVEL, tasks: p < LEVEL ? null : tasksNeeded(...wins, ties, pairs.length) });
  });

  const repeats = votes.filter(round => round.repeat !== undefined);
  const choices = counted.filter(round => round.cards.length > 1 && !round.vote.tie);
  const size = (task, id) => words(taskOf(task).drafts[id]).length;
  const sized = results.filter(item => item.result && size(item.task, item.a) !== size(item.task, item.b));
  const judged = results.flatMap(item => {
    const pick = taskOf(item.task).judge?.find(call => call.a === item.a && call.b === item.b)?.pick;
    return item.result && ids.includes(pick) ? [pick === (item.result > 0 ? item.a : item.b)] : [];
  });
  const times = counted.map(round => round.vote.ms).filter(Number.isFinite).sort((a, b) => a - b);
  // A vote is rushed when drafts seen for the first time went by at over 1,000 words a minute.
  const seen = new Set();
  const rushed = counted.filter(({ task, cards, vote }) => {
    const fresh = cards.filter(key => !seen.has(task + ' ' + key));
    fresh.forEach(key => seen.add(task + ' ' + key));
    return vote.ms < fresh.reduce((sum, key) => sum + size(task, key), 0) * 60;
  }).length;
  const checks = {
    repeats: { same: repeats.filter(round => sameCall(round.vote, run.votes[round.repeat])).length, total: repeats.length },
    first: { picked: choices.filter(round => round.cards[0] === round.vote.best).length, total: choices.length, expected: choices.reduce((sum, round) => sum + 1 / round.cards.length, 0) },
    longer: { picked: sized.filter(item => (size(item.task, item.a) > size(item.task, item.b)) === item.result > 0).length, total: sized.length },
    judge: { same: judged.filter(Boolean).length, total: judged.length },
    seconds: times.length ? times[Math.floor(times.length / 2)] / 1000 : null, rushed,
  };
  const why = set.writers.map(({ id }) => {
    const counts = new Map();
    for (const round of counted) {
      const won = round.vote.best && cardsFor(set, taskOf(round.task)).find(card => card.key === round.vote.best).writers.includes(id);
      if (won) for (const reason of round.vote.why || []) counts.set(reason, (counts.get(reason) || 0) + 1);
    }
    return { id, label: label(id), counts: [...counts].sort((a, b) => b[1] - a[1]) };
  }).filter(item => item.counts.length);

  const [first, second] = ranking;
  const beats = id => pairs.filter(pair => (pair.a === id || pair.b === id)).every(pair => pair.clear && [pair.a, pair.b][pair.leader] === id);
  const status = !results.length && run.mode !== 'keep' ? 'empty' : first.share === second.share ? 'even' : beats(first.id) ? 'clear' : 'leads';
  return { status, ranking, pairs, checks, why, rounds: votes.length, tasks: new Set(counted.map(round => round.task)).size };
}

// Marks the words two near-identical drafts do not share. Returns null when they differ too much for that to help.
export function differences(a, b) {
  const [x, y] = [a, b].map(text => text.split(/\s+/));
  if (x.length * y.length > 1e6) return null;
  const table = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) {
    table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  }
  if (2 * table[0][0] / (x.length + y.length) < 0.8) return null;
  const marks = [new Set(), new Set()];
  let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { i++; j++; }
    else if (j >= y.length || (i < x.length && table[i + 1][j] >= table[i][j + 1])) marks[0].add(i++);
    else marks[1].add(j++);
  }
  return marks;
}

export function runReport(set, run) {
  return { game: run.mode, startedAt: run.startedAt, finishedAt: run.finishedAt, summary: evaluate(set, run),
    votes: run.votes.map((vote, i) => {
      const { task: id, cards, repeat } = run.rounds[i];
      const task = set.tasks.find(item => item.id === id);
      const name = key => cardLabel(set, task, key);
      return { task: task.title, shown: cards.map(name), ...vote, ...(vote.best && { best: name(vote.best), worst: name(vote.worst) }), ...(repeat !== undefined && { repeatOf: repeat + 1 }) };
    }), set: setFile(set) };
}

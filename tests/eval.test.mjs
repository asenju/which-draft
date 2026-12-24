import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/examples.json' with { type: 'json' };
import extra from '../src/briefs.json' with { type: 'json' };
import { preparePrompt } from '../server/providers.mjs';
import { buildRounds, cardsFor, differences, evaluate, exampleSet, holm, makeSet, pairResults, readSet, runReport, sampleBriefs, setFile, signTest, startRun, tasksNeeded, wilson, winsNeeded } from '../src/eval.js';
import { localStore, merge } from '../src/store.js';
import { pageStore } from '../page/store.js';

const examples = exampleSet(data);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' is not ' + expected);
const seeded = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const items = n => Array.from({ length: n }, (_, i) => ({ prompt: 'Brief ' + i, drafts: ['Red text ' + i, 'Blue and longer text ' + i, 'Green ' + i] }));
const small = n => makeSet('Small', ['Red', 'Blue', 'Green'], items(n), 'small');
// A judge who always ranks the writers in one fixed order.
const vote = (mode, order) => round => {
  if (mode === 'keep') return { like: round.cards[0] === order[0] };
  const ranked = order.filter(key => round.cards.includes(key));
  return { best: ranked[0], worst: ranked.at(-1) };
};
const play = (set, mode, order, seed) => {
  const run = startRun(set, mode, seeded(seed));
  return { ...run, votes: run.rounds.map(vote(mode, order)) };
};

test('the sign test, correction and interval match known values', () => {
  near(signTest(8, 0), 0.0078125); near(signTest(7, 1), 0.0703125); near(signTest(1, 7), 0.0703125);
  assert.equal(signTest(4, 4), 1); assert.equal(signTest(0, 0), 1);
  holm([0.01, 0.04, 0.03]).forEach((p, i) => near(p, [0.03, 0.06, 0.06][i]));
  const [low, high] = wilson(0.5, 10);
  assert.ok(Math.abs(low - 0.2366) < 1e-3 && Math.abs(high - 0.7634) < 1e-3);
  assert.equal(winsNeeded(8, 3), 8); assert.equal(winsNeeded(5), null); assert.equal(winsNeeded(20, 3), 16);
  assert.equal(tasksNeeded(4, 4, 0), null); assert.ok(tasksNeeded(6, 2, 0, 3) > 8);
});

test('identical drafts share one card and are never put to a vote', () => {
  const task = examples.tasks.find(item => item.id === 'case-04');
  assert.deepEqual(cardsFor(examples, task).map(card => card.writers), [['astra', 'sol'], ['astra-skills']]);
  assert.equal(buildRounds(examples, 'duel', seeded()).filter(round => round.task === 'case-04' && round.repeat === undefined).length, 1);
  const run = play(examples, 'most', ['sol', 'astra', 'astra-skills']);
  const tie = pairResults(examples, run).filter(item => item.task === 'case-04' && item.a === 'astra' && item.b === 'sol');
  assert.deepEqual(tie, [{ task: 'case-04', a: 'astra', b: 'sol', result: 0, same: true }]);
});

test('each game shows every draft, covers all tasks early and replays a few rounds with the order reversed', () => {
  const set = small(8);
  for (const [mode, count] of [['most', 8], ['duel', 24], ['keep', 24]]) for (const seed of [1, 2, 3]) {
    const rounds = buildRounds(set, mode, seeded(seed));
    const originals = rounds.filter(round => round.repeat === undefined), repeats = rounds.filter(round => round.repeat !== undefined);
    assert.equal(originals.length, count);
    assert.equal(new Set(originals.map(round => round.task + [...round.cards].sort())).size, count);
    assert.equal(new Set(rounds.slice(0, 7).map(round => round.task)).size, 7);
    assert.ok(repeats.length >= 2);
    for (const round of repeats) {
      assert.deepEqual(round.cards, [...rounds[round.repeat].cards].reverse());
      assert.ok(rounds.indexOf(round) - round.repeat > 2);
    }
  }
});

test('every game recovers a consistent judge, whatever the display order', () => {
  for (const mode of ['most', 'duel', 'keep']) for (const seed of [3, 11]) {
    const result = evaluate(small(12), play(small(12), mode, ['w2', 'w3', 'w1'], seed));
    assert.equal(result.status, 'clear');
    assert.equal(result.ranking[0].label, 'Blue');
    assert.deepEqual(result.pairs[0].wins, [0, 12]);
    assert.equal(result.checks.repeats.same, result.checks.repeats.total);
  }
});

test('a sweep on few tasks is a lead, and repeats never add evidence', () => {
  const result = evaluate(small(5), play(small(5), 'duel', ['w1', 'w2', 'w3']));
  assert.equal(result.status, 'leads');
  assert.equal(result.pairs[0].clear, false);
  const set = small(8), run = play(set, 'most', ['w1', 'w2', 'w3']);
  const flipped = { ...run, votes: run.votes.map((item, i) => run.rounds[i].repeat === undefined ? item : { best: 'w3', worst: 'w1' }) };
  assert.deepEqual(evaluate(set, flipped).pairs, evaluate(set, run).pairs);
  assert.equal(evaluate(set, flipped).checks.repeats.same, 0);
});

test('ties, early stops and unranked middle drafts are not turned into wins', () => {
  const set = small(8), run = startRun(set, 'most', seeded());
  const ties = evaluate(set, { ...run, votes: run.rounds.map(() => ({ tie: true })) });
  assert.equal(ties.status, 'even');
  assert.deepEqual(ties.pairs[0].wins, [0, 0]);
  assert.equal(ties.pairs[0].ties, 8);
  assert.equal(evaluate(set, { ...run, votes: [] }).status, 'empty');
  assert.equal(evaluate(set, { ...run, votes: run.votes.concat(run.rounds.slice(0, 3).map(vote('most', ['w1', 'w2', 'w3']))) }).pairs[0].wins[0], 3);
  const four = makeSet('Four', ['A', 'B', 'C', 'D'], [{ prompt: 'x', drafts: ['a', 'b', 'c', 'd'] }]);
  const one = { mode: 'most', rounds: [{ task: 't1', cards: ['w1', 'w2', 'w3', 'w4'] }], votes: [{ best: 'w1', worst: 'w4' }] };
  assert.equal(pairResults(four, one).length, 5);
});

test('checks report position, length, AI agreement and rushed votes', () => {
  const run = startRun(examples, 'duel', seeded());
  run.votes = run.rounds.map(round => ({ best: round.cards[0], worst: round.cards[1], ms: 10 }));
  const { checks } = evaluate(examples, run);
  assert.equal(checks.first.picked, checks.first.total);
  assert.equal(checks.repeats.same, 0);
  assert.equal(checks.judge.total, 6);
  assert.ok(checks.rushed > 0);
  assert.equal(evaluate(examples, play(examples, 'most', ['astra', 'sol', 'astra-skills'])).checks.judge.same, 6);
});

test('sets survive a save and load, and bad files explain the problem', () => {
  const again = readSet(JSON.stringify(setFile(examples)));
  assert.equal(again.tasks.length, 8);
  assert.deepEqual(Object.values(again.tasks[0].drafts), Object.values(examples.tasks[0].drafts));
  const bad = [['{', /valid JSON/], ['{}', /tasks/], [{ tasks: [{ prompt: 'x', drafts: { A: 'a' } }] }, /2 to 4/], [{ tasks: [{ prompt: '', drafts: { A: 'a', B: 'b' } }] }, /no prompt/],
    [{ tasks: [{ prompt: 'x', drafts: { A: 'a', B: ' ' } }] }, /no draft from B/], [{ tasks: [{ prompt: 'x', drafts: { A: 'a', B: 'b' } }, { prompt: 'y', drafts: { A: 'a', C: 'c' } }] }, /Task 2/]];
  for (const [file, message] of bad) assert.throws(() => readSet(typeof file === 'string' ? file : JSON.stringify(file)), message);
  const report = runReport(examples, play(examples, 'most', ['astra', 'sol', 'astra-skills']));
  assert.ok(report.votes.every(item => item.shown.includes(item.best)));
});

test('a short string cannot stand in for drafts from numbered writers', () => {
  const task = { prompt: 'Write a reply', drafts: { 0: 'Yes', 1: 'No' } };
  const load = tasks => readSet(JSON.stringify({ tasks }));
  const invalid = { ...task, drafts: 'OK' };
  assert.throws(() => load([invalid]), /Task 1.*drafts/);
  assert.throws(() => load([task, invalid]), /Task 2.*drafts/);
  assert.deepEqual(load([task]).writers.map(writer => writer.label), ['0', '1']);
});

test('the 20 sample briefs are complete, share product facts and keep their own word limits', () => {
  const briefs = sampleBriefs(data, extra);
  assert.equal(briefs.length, 20);
  for (const key of ['id', 'title', 'prompt']) assert.equal(new Set(briefs.map(item => item[key])).size, 20);
  for (const { id, instructions, context, limit, prompt } of briefs) {
    assert.ok(instructions.startsWith('Maximum ' + limit + ' words'), id);
    assert.deepEqual(Object.keys(context).filter(key => key !== 'asOf'), ['fictional', 'sender', 'recipient', 'relationship', 'productFacts', 'evidence'], id);
    assert.deepEqual(context.productFacts, briefs[0].context.productFacts, id);
    const { input } = preparePrompt({ prompt, format: 'Custom', words: 0, skills: [] });
    assert.ok(input.startsWith(prompt) && !input.includes('Target length'), id);
  }
  assert.match(preparePrompt({ prompt: 'x', format: 'Email', words: 100, skills: [] }).input, /approximately 100 words/);
  const set = makeSet('Twenty', ['A', 'B', 'C'], briefs.map(item => ({ ...item, drafts: ['a', 'b', 'c'] })));
  assert.deepEqual(set.tasks[8].context, briefs[8].context);
  assert.equal(winsNeeded(set.tasks.length, 3), 16);
  const again = readSet(JSON.stringify(setFile(set)));
  assert.deepEqual([again.tasks[8].context, again.tasks[8].instructions], [briefs[8].context, briefs[8].instructions]);
});

test('near-identical drafts get their differing words marked', () => {
  const words = 'one two three four five six seven eight nine ten';
  assert.deepEqual(differences(words, words.replace('five', '5')).map(set => [...set]), [[4], [4]]);
  assert.equal(differences(words, 'a completely different draft'), null);
});

test('saved games survive a reload, and blocked storage is reported', () => {
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  assert.equal(localStore(storage).saveRun({ id: 'r', updatedAt: '1' }), true);
  let seen;
  localStore(storage).subscribe(state => { seen = state; });
  assert.deepEqual(seen.runs, [{ id: 'r', updatedAt: '1' }]);
  assert.equal(localStore({ getItem: () => null, setItem() { throw new Error('full'); } }).saveRun({ id: 'r' }), false);
  assert.deepEqual(merge([{ id: 'r', updatedAt: '2' }], [{ id: 'r', updatedAt: '1' }]), [{ id: 'r', updatedAt: '2' }]);
});

test('a repeated round counts as the same call only when the least pick matches too', () => {
  const set = small(8), run = play(set, 'most', ['w1', 'w2', 'w3']);
  const changed = { ...run, votes: run.votes.map((item, i) => run.rounds[i].repeat === undefined ? item : { best: 'w1', worst: 'w2' }) };
  assert.equal(evaluate(set, changed).checks.repeats.same, 0);
});

test('two tabs keep each other\'s games, and deleting in one tab clears both', () => {
  const memory = new Map();
  let full = false;
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => { if (full) throw new Error('full'); memory.set(key, value); } };
  const saved = () => JSON.parse(memory.get('which-draft')).runs.map(run => run.id).sort();
  const one = localStore(storage), two = localStore(storage);
  one.saveRun({ id: 'a', updatedAt: '1' }); two.saveRun({ id: 'b', updatedAt: '2' });
  assert.deepEqual(saved(), ['a', 'b']);
  one.clear(); two.saveRun({ id: 'c', updatedAt: '3' });
  assert.deepEqual(saved(), ['c']);
  full = true;
  assert.equal(one.saveRun({ id: 'd', updatedAt: '4' }), false);
  full = false;
  one.saveRun({ id: 'e', updatedAt: '5' });
  assert.deepEqual(saved(), ['c', 'd', 'e']);
});

test('drafts loaded on a published page are stored where only their owner can read them', async () => {
  const docs = new Map(), wait = () => new Promise(resolve => setTimeout(resolve, 5));
  const query = (path, keep = () => true) => ({
    where: (key, _, value) => query(path, doc => doc[key] === value),
    onSnapshot(listener) { listener({ docs: [...docs].filter(([id, doc]) => id.slice(0, id.lastIndexOf('/')) === path && keep(doc)).map(([, doc]) => ({ data: () => doc })) }); return () => {}; },
  });
  const db = { doc: path => ({ set: async doc => { docs.set(path, doc); }, delete: async () => { docs.delete(path); } }), collection: path => query(path) };
  const visit = id => pageStore({ use: async name => name === 'db' ? db : { id: async () => id } });
  const setsSeen = async store => { const seen = []; store.subscribe(state => seen.push(...state.sets.map(set => set.id))); await wait(); return seen; };
  visit('ann').saveSet({ id: 's', writers: [], tasks: [] });
  await wait();
  assert.deepEqual([...docs.keys()], ['data/users/ann/lists/sets/s']);
  assert.deepEqual(await setsSeen(visit('ben')), []);
  const again = visit('ann');
  assert.deepEqual(await setsSeen(again), ['s']);
  again.clear();
  await wait();
  assert.equal(docs.size, 0);
});

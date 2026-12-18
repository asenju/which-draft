export const criteria = [
  ['brief', 'Follows instructions', 'Which draft does what the writer was asked to do?'],
  ['support', 'Factual support', 'Which stays closer to the supplied facts and avoids unsupported promises?'],
  ['clarity', 'Clarity', 'Which is easier to understand on the first read?'],
  ['voice', 'Voice and tone', 'Which sounds more natural for this reader and situation?'],
  ['economy', 'Economy', 'Which uses fewer unnecessary words without losing meaning?'],
];

export function words(text) {
  return text.match(/[\p{L}\p{N}]+(?:[’'.,-][\p{L}\p{N}]+)*/gu) || [];
}

export function mechanics(text, { limit, required, forbidden } = {}) {
  const tokens = words(text);
  const parts = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text), item => item.segment)
    : text.split(/[.!?\n]+/);
  const lengths = parts.map(part => words(part).length).filter(Boolean);
  const phrases = new Map();
  const normalized = tokens.map(word => word.toLowerCase());
  for (let i = 0; i + 4 <= normalized.length; i++) {
    const phrase = normalized.slice(i, i + 4).join(' ');
    const last = phrases.get(phrase);
    if (!last || last.index + 4 <= i) phrases.set(phrase, { index: i, count: (last?.count || 0) + 1 });
  }
  const repeated = [...phrases.entries()].filter(([, value]) => value.count > 1)
    .sort((a,b) => b[1].count - a[1].count).slice(0, 3).map(([phrase, value]) => ({ phrase, count: value.count }));
  const constraints = [];
  if (Number(limit) > 0) constraints.push({ label: 'Within ' + limit + ' words', pass: tokens.length <= Number(limit) });
  for (const [list, include] of [[required,true],[forbidden,false]]) {
    for (const term of new Set((list || '').split('\n').map(x => x.trim()).filter(Boolean))) {
      constraints.push({ label: (include ? 'Includes “' : 'Avoids “') + term + '”', pass: text.includes(term) === include });
    }
  }
  return {
    words: tokens.length, characters: [...text].length,
    sentences: lengths.length, longest: lengths.reduce((n, x) => Math.max(n, x), 0),
    repeated, constraints,
  };
}

// Draft labels are display positions. Preserve the original model order in every tally.
export function makeRound(item, reverse = crypto.getRandomValues(new Uint8Array(1))[0] % 2) {
  return { ...item, order: reverse ? [1, 0] : [0, 1] };
}

export function tally(rounds, key = 'overall') {
  const result = { wins: [0, 0], tie: 0, neither: 0, skipped: 0 };
  for (const { choices, order } of rounds) {
    const pick = choices?.[key];
    if (pick === 'A' || pick === 'B') result.wins[order[pick === 'A' ? 0 : 1]]++;
    else if (pick === 'tie' || pick === 'neither') result[pick]++;
    else result.skipped++;
  }
  return result;
}

export function benchmarkPrompt(item) {
  return [item.task, item.instructions, JSON.stringify(item.context, null, 2)].join('\n\n');
}

export function benchmarkRounds(data, pairId) {
  const pair = data.summary.comparisons.find(pair => pair.id === pairId);
  const ids = [pair.leftVariant, pair.rightVariant];
  const labels = ids.map(id => data.variants.find(v => v.id === id).label);
  return data.cases.map(item => {
    const outputs = ids.map(id => item.outputs.find(output => output.variantId === id));
    const prompt = benchmarkPrompt(item);
    return makeRound({ id: item.id, labels, prompt, task:item.task, instructions:item.instructions, context:item.context,
      drafts: outputs.map(o => o.message), checks: outputs.map(o => o.mechanics),
      verdict: item.comparisons.find(c => c.id === pairId).outcome });
  });
}

export function resultsFor(rounds) {
  const totals = Object.fromEntries(['overall', ...criteria.map(([id]) => id)].map(id => [id, tally(rounds,id)]));
  const decisions = rounds.map(round => ({
    ...round, displayed: round.order.map(i=>round.labels[i]),
    measurements: round.drafts.map((text, i) => ({ ...mechanics(text, round.rules), ...(round.checks ? { benchmark:round.checks[i] } : {}) })),
  }));
  return { models: rounds[0].labels, totals, decisions };
}

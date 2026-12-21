import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Undo2 } from 'lucide-react';
import { cardsFor, differences, minutesFor, pairCount, readSet, reasons, setFile, startRun, winsNeeded } from '../eval.js';
import { merge, upsert } from '../store.js';
import Facts from './Facts.jsx';
import Results, { gameNames, saveFile } from './Results.jsx';

const letters = ['A', 'B', 'C', 'D'];
const top = () => window.scrollTo(0, 0);
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

const sheet = (x, y, mark, lines = [14, 14, 9]) => <g transform={`translate(${x} ${y})`} key={x}>
  <rect width="26" height="36" rx="2.5" className="sheet"/>
  {lines.map((width, i) => <path key={i} d={`M6 ${9 + i * 5}h${width}`} className="line"/>)}
  {mark && <g transform="translate(13 36)"><circle r="8" className={'mark ' + mark}/>
    <path d={{ more: 'M-3.5 0h7M0-3.5v7', less: 'M-3.5 0h7', yes: 'M-3.5 .5l2.5 2.5 4.5-5.5' }[mark]} className="glyph"/></g>}
</g>;
const art = {
  most: [sheet(9, 14, 'less', [14, 10, 14]), sheet(41, 4, 'more'), sheet(73, 14, null, [12, 14, 7])],
  duel: [sheet(9, 6, 'more'), sheet(41, 12, null, [12, 14, 7])],
  keep: [sheet(9, 6, 'yes')],
};
const blurbs = {
  most: writers => 'See all ' + writers + ' drafts at once. Tap the one you like most, then the one you like least.',
  duel: () => 'See two drafts at a time. Tap the one you like more.',
  keep: () => 'See one draft at a time. Keep it or cut it. This shows if any draft is good enough.',
};

function Home({ tabs, sets, setId, setSetId, mode, setMode, runs, onStart, onOpen, onLoad, onClear, saved, canSave }) {
  const [error, setError] = useState('');
  const [clearing, setClearing] = useState(false);
  const set = sets.find(item => item.id === setId) || sets[0];
  const modes = set.writers.length > 2 ? ['most', 'duel', 'keep'] : ['duel', 'keep'];
  const active = modes.includes(mode) ? mode : modes[0];
  const sizes = useMemo(() => Object.fromEntries(modes.map(id => [id, minutesFor(set, id)])), [set]);
  const wins = winsNeeded(set.tasks.length, pairCount(set));
  const games = runs.filter(run => sets.some(item => item.id === run.setId));
  const open = games.filter(run => !run.finishedAt), done = games.filter(run => run.finishedAt);
  async function load(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try { setError(''); onLoad(readSet(await file.text())); } catch (problem) { setError(problem.message); }
  }
  return <section className="game-home">
    <h1>Which do you like more?</h1>
    <p>Read fast and go with your gut. You see who wrote what after the last round.</p>
    {tabs}
    {open.length > 0 && <div className="game-resume">{open.slice(0, 3).map(run => <div key={run.id}>
      <span>{gameNames[run.mode]}, {sets.find(item => item.id === run.setId).name}. You did {run.votes.length} of {run.rounds.length} rounds.</span>
      <button className="button" onClick={() => onOpen(run)}>Resume</button>
    </div>)}</div>}
    <fieldset className="modes"><legend>Pick a game</legend>{modes.map(id => <label key={id} className={id === active ? 'mode active' : 'mode'}>
      <input type="radio" name="mode" value={id} checked={id === active} onChange={() => setMode(id)}/>
      <svg viewBox="0 0 108 62" aria-hidden="true">{art[id]}</svg>
      <strong>{gameNames[id]}</strong>
      <span>{blurbs[id](set.writers.length === 3 ? 'three' : 'four')}</span>
      <small>{plural(sizes[id].rounds, 'round')}, about {sizes[id].minutes} min</small>
    </label>)}</fieldset>
    <div className="game-go">
      <button className="button primary" disabled={!sizes[active].rounds} onClick={() => onStart(set, active)}>Start <ArrowRight size={16}/></button>
      <p className="grade-note">{done.some(run => run.setId === set.id) ? 'You already saw who wrote these drafts, so a new game is less blind.' : 'You can stop at any time and pick up where you left off.'}</p>
    </div>
    <div className="game-set">
      <label className="field" htmlFor="game-set">Drafts to judge
        <select id="game-set" value={set.id} onChange={event => setSetId(event.target.value)}>{sets.map(item => <option key={item.id} value={item.id}>{item.name} ({plural(item.tasks.length, 'task')}, {item.writers.length} writers)</option>)}</select>
      </label>
      <p className="grade-note">{wins === null ? 'This set is too small to name a clear favorite. Use it to get a feel for the drafts.'
        : wins === set.tasks.length ? 'With ' + set.tasks.length + ' tasks, a writer must win every one to count as a clear favorite. Add tasks to detect smaller differences.'
        : 'With ' + set.tasks.length + ' tasks, a writer must win at least ' + wins + ' to count as a clear favorite.'}</p>
      <div className="grade-actions">
        <label className="text-button file-button">Load your own drafts<input type="file" accept=".json,application/json" onChange={load}/></label>
        {canSave && <button className="text-button" onClick={() => saveFile('which-draft-set.json', setFile(set))}>Save this set as a file</button>}
      </div>
      <details><summary>File format</summary><pre className="format">{'{\n  "name": "Launch emails",\n  "tasks": [\n    {\n      "title": "Announce the launch",\n      "prompt": "The brief every writer got",\n      "drafts": {\n        "Writer one": "Text",\n        "Writer two": "Text"\n      }\n    }\n  ]\n}'}</pre><p className="grade-note">Use 2 to 4 writers and the same writers in every task.</p></details>
      {error && <p role="alert">{error}</p>}
      {!saved && <p role="alert">This browser is not saving your games. Finish and copy your results before you close the page.</p>}
    </div>
    {done.length > 0 && <div className="game-past"><h2>Past games</h2><ul>{done.map(run => <li key={run.id}><button className="text-button" onClick={() => onOpen(run)}>
      {gameNames[run.mode]}, {sets.find(item => item.id === run.setId).name}</button> <span>{new Date(run.finishedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></li>)}</ul></div>}
    {(games.length > 0 || sets.length > 1) && <div className="grade-actions">{clearing ? <>
      <span>Delete every saved game and loaded set?</span><button className="button" onClick={() => { setClearing(false); onClear(); }}>Delete all</button><button className="text-button" onClick={() => setClearing(false)}>Keep them</button>
    </> : <button className="text-button" onClick={() => setClearing(true)}>Delete saved games</button>}</div>}
  </section>;
}

function DraftText({ text, marks }) {
  if (!marks) return text;
  let word = -1;
  return text.split(/(\s+)/).map((part, i) => i % 2 ? part : marks.has(++word) ? <mark key={i}>{part}</mark> : part);
}

function Play({ set, run, onSave, onReveal, onLeave }) {
  const [best, setBest] = useState(null);
  const [why, setWhy] = useState([]);
  const [leaving, setLeaving] = useState(null);
  const [stopping, setStopping] = useState(false);
  const started = useRef(performance.now());
  const timer = useRef();
  const position = run.votes.length, total = run.rounds.length, round = run.rounds[position];
  useEffect(() => () => clearTimeout(timer.current), []);
  const task = round && set.tasks.find(item => item.id === round.task);
  const cards = useMemo(() => task ? round.cards.map(key => cardsFor(set, task).find(card => card.key === key)) : [], [set, task, round]);
  const marks = useMemo(() => cards.length === 2 ? differences(cards[0].text, cards[1].text) : null, [cards]);

  function go(votes) {
    clearTimeout(timer.current);
    onSave({ ...run, votes, updatedAt: new Date().toISOString() });
    setBest(null); setWhy([]); setLeaving(null); setStopping(false);
    started.current = performance.now();
    top();
  }
  function commit(vote) {
    if (leaving) return;
    const full = { ...vote, ...(vote.best && why.length && { why }), ms: Math.round(performance.now() - started.current), at: new Date().toISOString() };
    setLeaving(full);
    timer.current = setTimeout(() => go([...run.votes, full]), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
  }
  function pick(index) {
    const key = cards[index]?.key;
    if (!key || leaving) return;
    if (cards.length === 1) return;
    if (cards.length === 2) return commit({ best: key, worst: cards[1 - index].key });
    if (best === key) return setBest(null);
    if (best) return commit({ best, worst: key });
    setBest(key);
  }
  const undo = () => { if (position && !leaving) go(run.votes.slice(0, -1)); };

  const keys = useRef();
  keys.current = event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.target.closest?.('input,textarea,select')) return;
    const key = event.key.toLowerCase();
    const act = key === 'z' ? undo : !round ? null
      : cards.length === 1 ? { arrowleft: () => commit({ like: false }), arrowright: () => commit({ like: true }) }[key]
      : key === 't' ? () => commit({ tie: true })
      : cards.length === 2 && key === 'arrowleft' ? () => pick(0) : cards.length === 2 && key === 'arrowright' ? () => pick(1)
      : '1234'.includes(key) ? () => pick(Number(key) - 1) : 'abcd'.includes(key) ? () => pick('abcd'.indexOf(key)) : null;
    if (act) { event.preventDefault(); act(); }
  };
  useEffect(() => {
    const listen = event => keys.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const bar = <div className="game-top">
    <span role="status">{round ? 'Round ' + (position + 1) + ' of ' + total : 'All ' + total + ' rounds done'}</span>
    <div className="progress" aria-hidden="true"><i style={{ width: position / total * 100 + '%' }}/></div>
    <button className="text-button" disabled={!position} onClick={undo}><Undo2 size={14}/> Undo</button>
    {round && <button className="text-button" aria-expanded={stopping} onClick={() => setStopping(!stopping)}>Stop</button>}
  </div>;
  if (!round) return <section className="game-play">{bar}<div className="game-done">
    <h1>Ready to see who wrote them?</h1>
    <p>Your picks lock when you reveal the writers.</p>
    <button className="button primary" autoFocus onClick={onReveal}>Reveal the writers <ArrowRight size={16}/></button>
  </div></section>;

  const state = key => {
    const vote = leaving || { best };
    return 'like' in vote ? (vote.like ? 'more' : 'less') : vote.tie ? '' : key === vote.best ? 'more' : key === vote.worst ? 'less' : '';
  };
  const single = cards.length === 1, many = cards.length > 2;
  const tags = { more: single ? 'Keep' : many ? 'Most' : 'More', less: single ? 'Cut' : many ? 'Least' : 'Less' };
  const ask = single ? 'Would you use this?' : !many ? 'Which do you like more?' : best ? 'Which do you like least?' : 'Which do you like most?';
  return <section className="game-play">
    {bar}
    {stopping && <div className="game-resume"><div><span>You did {position} of {total} rounds. Revealing the writers ends this game.</span>
      <button className="button" disabled={!position} onClick={onReveal}>Reveal now</button><button className="button" onClick={onLeave}>Save for later</button><button className="text-button" onClick={() => setStopping(false)}>Keep going</button></div></div>}
    <div className="game-task"><h2>{task.title}</h2>
      {task.instructions && <p>{task.instructions}</p>}
      <details key={position}><summary>{task.context ? 'Facts the writers had' : 'Full prompt'}</summary>{task.context ? <div className="grade-brief"><Facts value={task.context}/></div> : <p className="custom-prompt">{task.prompt}</p>}</details>
      {marks && <p>These two are almost the same. The words that differ are marked.</p>}
    </div>
    <div className={'game-cards of-' + cards.length + (leaving ? ' leaving' : '')} key={'cards' + position}>{cards.map((card, i) => <article key={card.key} className={state(card.key)}
      onClick={() => { if (!String(window.getSelection())) pick(i); }}>
      <h3>{single ? 'Draft' : 'Draft ' + letters[i]}{state(card.key) && <b>{tags[state(card.key)]}</b>}</h3>
      <div className="blind-text"><DraftText text={card.text} marks={marks?.[i]}/></div>
    </article>)}</div>
    <div className="vote-bar"><div>
      {!single && <div className="why" role="group" aria-label="Why, if you want to say"><span>Why?</span>{reasons.map(reason => <button key={reason} aria-pressed={why.includes(reason)}
        onClick={() => setWhy(why.includes(reason) ? why.filter(item => item !== reason) : [...why, reason])}>{reason}</button>)}</div>}
      <p>{ask}</p>
      <div className="votes">{single ? <>
        <button onClick={() => commit({ like: false })}>Cut <kbd>←</kbd></button><button onClick={() => commit({ like: true })}>Keep <kbd>→</kbd></button>
      </> : <>{cards.map((card, i) => <button key={i} aria-pressed={best === card.key} onClick={() => pick(i)}>{letters[i]} <kbd>{many ? i + 1 : '←→'[i]}</kbd></button>)}
        <button className="tie" onClick={() => commit({ tie: true })}>Same <kbd>T</kbd></button></>}</div>
    </div></div>
  </section>;
}

export default function Game({ tabs, examples, store, newSet, canSave = true, startOn = null, onView }) {
  const [saved, setSaved] = useState({ runs: [], sets: [] });
  const [storing, setStoring] = useState(true);
  const [runId, setRunId] = useState(startOn);
  const [setId, setSetId] = useState(examples.id);
  const [mode, setMode] = useState('most');
  // A store can report again later, for example when another device's games arrive. Keep whichever copy is newer.
  useEffect(() => store.subscribe(next => setSaved(now => ({ runs: merge(now.runs, next.runs), sets: merge(now.sets, next.sets) }))), [store]);
  const saveRun = useCallback(run => { setSaved(now => ({ ...now, runs: upsert(now.runs, run) })); setStoring(store.saveRun(run)); }, [store]);
  const addSet = useCallback(set => {
    const item = { ...set, updatedAt: new Date().toISOString() };
    setSaved(now => ({ ...now, sets: upsert(now.sets, item) })); setStoring(store.saveSet(item)); setSetId(item.id); setRunId(null);
  }, [store]);
  useEffect(() => { if (newSet) addSet(newSet); }, [newSet, addSet]);

  useEffect(() => { onView?.(runId); }, [runId, onView]);

  const sets = [examples, ...saved.sets];
  const run = saved.runs.find(item => item.id === runId);
  const set = run && sets.find(item => item.id === run.setId);
  const open = item => { setRunId(item?.id ?? null); top(); };
  function start(from, kind) {
    const next = startRun(from, kind);
    saveRun(next); open(next);
  }
  if (!run || !set) return <Home {...{ tabs, sets, setId, setSetId, mode, setMode, runs: saved.runs, canSave, saved: storing }} onStart={start} onOpen={open} onLoad={addSet}
    onClear={() => { store.clear(); setSaved({ runs: [], sets: [] }); setSetId(examples.id); }}/>;
  if (run.finishedAt) return <Results set={set} run={run} canSave={canSave} onHome={() => open(null)}/>;
  return <Play key={run.id} set={set} run={run} onSave={saveRun} onLeave={() => open(null)} onReveal={() => {
    const now = new Date().toISOString();
    saveRun({ ...run, finishedAt: now, updatedAt: now }); top();
  }}/>;
}

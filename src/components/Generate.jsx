import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { makeSet } from '../eval.js';
import { makeRound } from '../grading.js';
import { samples } from '../samples.js';

const providers = { openai: 'OpenAI', openrouter: 'OpenRouter', google: 'Google Gemini', anthropic: 'Anthropic' };

async function request(route, body, signal) {
  const res = await fetch('/api/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

function Setup({ value, update, index, disabled }) {
  const [models, setModels] = useState([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const { provider, apiKey } = value;
  async function loadModels() {
    setLoading(true);
    try {
      const rows = await request('models', { provider, apiKey });
      setModels(rows);
      setStatus(rows.length ? 'Choose a suggestion or enter a model ID.' : 'Enter a model ID manually.');
    } catch (err) { setStatus(err.message); }
    finally { setLoading(false); }
  }
  return <fieldset disabled={disabled || loading}>
    <legend>Setup {index + 1}</legend>
    <label className="field">Provider
      <select value={provider} onChange={e => {
        setStatus(''); setModels([]); update({provider: e.target.value, apiKey: '', model: ''});
      }}>{Object.entries(providers).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
    </label>
    <label className="field">API key
      <input type="password" required autoComplete="off" maxLength={1024} value={apiKey}
        onChange={e => {setStatus(''); setModels([]); update({apiKey: e.target.value});}} />
    </label>
    <button type="button" className="text-button" disabled={!apiKey.trim()} onClick={loadModels}>
      {loading ? 'Loading…' : 'List available models'}
    </button>
    <p className="grade-note" role="status">{status}</p>
    <label className="field">Model ID
      <input required list={'models-' + index} maxLength={200} value={value.model}
        onChange={e => update({model: e.target.value})} />
      <datalist id={'models-' + index}>{models.map(m => <option value={m.id} key={m.id}>{m.name}</option>)}</datalist>
    </label>
    <label className="field">Writing instructions (optional)
      <textarea rows="3" value={value.instructions} maxLength={3000}
        onChange={e => update({instructions: e.target.value})} />
    </label>
  </fieldset>;
}

const newSide = provider => ({ provider, apiKey: '', model: '', instructions: '' });

export default function Generate({ onStart, onSet }) {
  const [sides, setSides] = useState(() => ['openai','openrouter'].map(newSide));
  const [briefs, setBriefs] = useState(['']);
  const [withSamples, setWithSamples] = useState(false);
  const [words, setWords] = useState(250);
  const [format, setFormat] = useState('Custom');
  const [pending, setPending] = useState(null);
  const [finished, setFinished] = useState(0);
  const [error, setError] = useState('');
  const [partial, setPartial] = useState(null);
  // Finished drafts stay here while the form is open, so a retry only pays for the ones that failed.
  const cache = useRef(new Map());
  useEffect(() => () => pending?.abort(), [pending]);
  const typed = briefs.map((prompt, i) => ({ prompt, words, format, name: 'Writing brief ' + (i+1) })).filter(({ prompt }) => prompt.trim() || !withSamples);
  // Sample briefs state their own word limits, so they skip the shared target length and format.
  const tasks = withSamples ? [...typed, ...samples.map(item => ({ ...item, name: item.title, title: item.task, words: 0, format: 'Custom' }))] : typed;
  const ready = tasks.every(task => task.prompt.trim());
  const total = tasks.length * sides.length;

  async function run(event) {
    event.preventDefault();
    if (pending || !ready) return;
    if (new Set(tasks.map(task => task.prompt.trim())).size < tasks.length) return setError('Two briefs are the same. Change or remove one.');
    const controller = new AbortController();
    setPending(controller);
    setError('');
    setPartial(null);
    const names = sides.map(s => providers[s.provider] + ' · ' + s.model.trim());
    const labels = names.map((name, i) => names.indexOf(name) === names.lastIndexOf(name) ? name : name + ' · Setup ' + (i+1));
    const jobs = tasks.flatMap(({ prompt, words, format, name }) => sides.map((side, i) => {
      const model = side.model.trim();
      return { prompt, words, format, side, model, where: 'Setup ' + (i+1) + (tasks.length > 1 ? ', ' + name : ''), key: JSON.stringify([i, side.provider, model, side.instructions, prompt, words, format]) };
    }));
    const draftsFor = i => jobs.slice(i * sides.length, (i+1) * sides.length).map(job => cache.current.get(job.key));
    const setOf = list => makeSet('Generated ' + new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), labels, list);
    try {
      const problems = [];
      const queue = jobs.filter(job => !cache.current.has(job.key));
      setFinished(total - queue.length);
      const work = async () => {
        for (let job = queue.shift(); job && !controller.signal.aborted; job = queue.shift()) {
          const { provider, apiKey, instructions } = job.side;
          try {
            const output = await request('generate', { provider, apiKey, model: job.model, prompt: job.prompt, words: job.words, format: job.format,
              skills: instructions.trim() ? [{name: 'Style', instructions}] : [] }, controller.signal);
            if (output.incomplete) throw new Error('One draft was cut short. Try a shorter brief.');
            cache.current.set(job.key, output.text);
            setFinished(n => n + 1);
          } catch (err) { problems.push(job.where + ': ' + err.message); }
        }
      };
      await Promise.all(Array.from({ length: 4 }, work));
      if (controller.signal.aborted) return;
      const written = tasks.map((task, i) => ({ ...task, drafts: draftsFor(i) }));
      if (problems.length) {
        // One draft that keeps failing must not cost the player the briefs that every setup finished.
        const finishedTasks = written.filter(task => task.drafts.every(draft => draft !== undefined));
        if (finishedTasks.length) setPartial(setOf(finishedTasks));
        throw new Error(total === 2 ? problems[0] : problems.length + ' of ' + total + ' drafts failed. ' + problems.slice(0, 3).join(' ') + (problems.length > 3 ? ' And ' + (problems.length - 3) + ' more.' : '') + ' Generate again to request only the missing drafts.');
      }
      if (total > 2) {
        onSet(setOf(written));
        return;
      }
      const outputs = written[0].drafts;
      if (outputs[0].trim() === outputs[1].trim()) {
        cache.current.clear();
        throw new Error('The two drafts are identical. Try different instructions.');
      }
      onStart([makeRound({
        generated: true, prompt: tasks[0].prompt, words, format, instructionsBySide: sides.map(s => s.instructions), labels, drafts: outputs
      })]);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message);
    } finally { setPending(null); }
  }

  return <form onSubmit={run} autoComplete="off">
    <p>Compare models or give the same model different instructions. Add several briefs to build a set you can play as a game. Your local server forwards each request to its selected provider. Providers may charge for requests.</p>
    <p className="grade-note">Listing models sends your key to that provider. Generating also sends the brief and instructions. Keys stay in this form until you leave it.</p>
    <fieldset disabled={!!pending}>
      {briefs.map((brief, i) => <div key={i}><label className="field">{briefs.length > 1 ? 'Writing brief ' + (i+1) : 'Shared writing brief'}<textarea required={!withSamples} value={brief} rows="4" maxLength={50000}
        onChange={e=>setBriefs(briefs.map((old, j) => i===j ? e.target.value : old))} /></label>
        {briefs.length > 1 && <button type="button" className="text-button" onClick={()=>setBriefs(briefs.filter((_, j) => i!==j))}>Remove brief {i+1}</button>}</div>)}
      <div className="grade-actions">
        {briefs.length < 30 && <button type="button" className="button" onClick={()=>setBriefs([...briefs, ''])}>Add a brief</button>}
        <button type="button" className="button" aria-pressed={withSamples} onClick={()=>setWithSamples(!withSamples)}>{withSamples ? 'Remove the ' : 'Use the '}{samples.length} sample briefs</button>
      </div>
      {withSamples && <details className="grade-review" open><summary>{samples.length} sample briefs added. Each one sets its own length.</summary>
        <ol>{samples.map(item => <li key={item.id}>{item.title} ({item.limit} words)</li>)}</ol></details>}
      <div className="grade-sides">
        <label className="field">Format<select value={format} onChange={e=>setFormat(e.target.value)}>
          {['Custom','Email','Product copy','Essay opening','Short story'].map(f=><option key={f}>{f}</option>)}
        </select></label>
        <label className="field">Target length<select value={words} onChange={e=>setWords(Number(e.target.value))}>
          {[100,250,500,1000].map(n=><option key={n} value={n}>{n} words</option>)}
        </select></label>
      </div>
    </fieldset>
    <div className="grade-sides">{sides.map((side, i) => <Setup key={i} index={i} value={side} disabled={!!pending}
      update={change=>setSides(items=>items.map((s,j)=>i===j ? {...s, ...change} : s))}/>)}</div>
    <div className="grade-actions">
      {sides.length < 4 && <button type="button" className="button" disabled={!!pending} onClick={()=>setSides([...sides, newSide('openai')])}>Add a setup</button>}
      {sides.length > 2 && <button type="button" className="text-button" disabled={!!pending} onClick={()=>setSides(sides.slice(0, -1))}>Remove setup {sides.length}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {partial && !pending && <button type="button" className="button" onClick={() => onSet(partial)}>Play the {partial.tasks.length === 1 ? 'brief' : partial.tasks.length + ' briefs'} that every setup finished</button>}
    <button type="submit" className="button primary" disabled={!!pending || !ready || sides.some(s=>!s.model.trim() || !s.apiKey.trim())}>
      {pending ? 'Writing ' + finished + ' of ' + total + '…' : total > 2 ? 'Generate ' + total + ' drafts' : 'Generate and shuffle'} <ArrowRight size={16}/>
    </button>
  </form>;
}

import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { makeRound } from '../grading.js';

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

export default function Generate({ onStart }) {
  const [sides, setSides] = useState(() => ['openai','openrouter'].map(provider => ({
    provider, apiKey: '', model: '', instructions: ''
  })));
  const [prompt, setPrompt] = useState('');
  const [words, setWords] = useState(250);
  const [format, setFormat] = useState('Custom');
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => () => pending?.abort(), [pending]);

  async function run(event) {
    event.preventDefault();
    if (pending || !prompt.trim()) return;
    const controller = new AbortController();
    setPending(controller);
    setError('');
    try {
      const outputs = await Promise.all(sides.map(({ provider, apiKey, model, instructions }) =>
        request('generate', { provider, apiKey, model: model.trim(), prompt, words, format,
          skills: instructions.trim() ? [{name: 'Style', instructions}] : [] }, controller.signal)
      ));
      if (outputs.some(o => o.incomplete)) throw new Error('One draft was cut short. Try a shorter brief.');
      if (outputs[0].text.trim() === outputs[1].text.trim()) throw new Error('The two drafts are identical. Try different instructions.');
      const labels = sides.map(s => providers[s.provider] + ' · ' + s.model.trim());
      onStart([makeRound({
        generated: true, prompt, words, format, instructionsBySide: sides.map(s => s.instructions),
        labels: labels[0] === labels[1] ? labels.map((name, i) => name + ' · Setup ' + (i+1)) : labels,
        drafts: outputs.map(o => o.text)
      })]);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message);
    } finally { setPending(null); }
  }

  return <form onSubmit={run} autoComplete="off">
    <p>Try two models or give the same model different instructions. Your local server forwards each request to its selected provider. Providers may charge for requests.</p>
    <p className="grade-note">Listing models sends your key to that provider. Generating also sends the brief and instructions. Keys stay in this form until you leave it.</p>
    <fieldset disabled={!!pending}>
      <label className="field">Shared writing brief<textarea required value={prompt} rows="4" maxLength={50000} onChange={e=>setPrompt(e.target.value)} /></label>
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
    {error && <p role="alert">{error}</p>}
    <button type="submit" className="button primary" disabled={!!pending || !prompt.trim() || sides.some(s=>!s.model.trim() || !s.apiKey.trim())}>
      {pending ? 'Writing both drafts…' : 'Generate and shuffle'} <ArrowRight size={16}/>
    </button>
  </form>;
}

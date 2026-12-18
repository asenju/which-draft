import { useState } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import { benchmarkPrompt, benchmarkRounds, criteria, makeRound, mechanics, resultsFor } from '../grading.js';
import data from '../examples.json';
import Generate from './Generate.jsx';

const labels = ['A', 'B'];
const emptyForm = { names:['',''], drafts:['',''], prompt:'', limit:'', required:'', forbidden:'' };
const picks = [['A','A'],['tie','Tie'],['B','B'],['neither','Neither']];
const pretty = key => key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./, c=>c.toUpperCase());

function Facts({ value }) {
  if (Array.isArray(value)) return <ul>{value.map((item,i)=><li key={i}><Facts value={item}/></li>)}</ul>;
  if (value && typeof value === 'object') return <dl>{Object.entries(value).filter(([key])=>key!=='fictional').map(([key,entry])=>
    <div key={key}><dt>{pretty(key)}</dt><dd><Facts value={entry}/></dd></div>)}</dl>;
  return String(value ?? '');
}

function DraftStats({text, rules, check}) {
  const stats = mechanics(text, rules);
  return <div className="draft-stats">
    <p>{check ? check.words + ' of ' + check.limit + ' words' : stats.words + ' words'} · {stats.characters} characters · {stats.sentences} {stats.sentences===1?'sentence':'sentences'}</p>
    <p>Longest sentence · {stats.longest} words</p>
    {check && !check.passed && check.failures.map(problem=><p className="eval-flag" key={problem}>{problem}</p>)}
    {stats.constraints.map(item=><p key={item.label} className={item.pass?'check-pass':'eval-flag'}>{item.pass?'Pass':'Fail'} · {item.label}</p>)}
    {stats.repeated.length>0 && <p>Repeated phrases include {stats.repeated.map(x=>'“'+x.phrase+'” ('+x.count+'×)').join(', ')}</p>}
  </div>;
}

function Ballot({ round, position, size, onSave, onBack, onExit }) {
  const [choices, setChoices] = useState(round.choices || {});
  const [note, setNote] = useState(round.note || '');
  return <section className="blind-round">
    <div className="grade-bar"><strong>{round.id ? 'Task '+(position+1)+' of '+size : 'Your drafts'} · Names hidden</strong>
      <button className="text-button" onClick={onExit}>{round.id || round.generated ? 'Exit test' : 'Edit inputs'}</button>
    </div>
    {round.context ? <div className="grade-brief">
      <h2>{round.task}</h2><p>{round.instructions}</p>
      <details><summary>Read the facts and context</summary><Facts value={round.context}/></details>
    </div> : <p className="custom-prompt">{round.prompt}</p>}
    <div className="grade-sides grade-read">{round.order.map((idx,i)=><article key={i}>
      <h2>Draft {labels[i]}</h2><div className="blind-text">{round.drafts[idx]}</div>
      <DraftStats text={round.drafts[idx]} check={round.checks?.[idx]} rules={round.rules}/>
    </article>)}</div>
    <p className="grade-note">Counts are descriptive. Sentence boundaries are approximate. Repeated phrases can be intentional.</p>
    <form onSubmit={event=>{event.preventDefault();if(choices.overall)onSave({...round,choices,note});}}>
      <h2>Which draft would you keep?</h2>
      <p className="grade-note">Choose an overall result. The five individual checks are optional. Choose Tie for equally good drafts or Neither if both miss the mark.</p>
      {[['overall','Overall',''],...criteria].map(([id,title,help])=><div className="criterion" key={id}>
        <div><strong>{title}</strong>{help&&<p>{help}</p>}</div>
        <div role="group" aria-label={title} className="picks">{picks.map(([value,name])=>
          <button key={value} type="button" aria-pressed={choices[id]===value} onClick={()=>setChoices({...choices,[id]:choices[id]===value?undefined:value})}>{name}</button>)}</div>
      </div>)}
      <label className="field">What made the difference? (optional)<textarea rows={2} value={note} maxLength={3000} onChange={e=>setNote(e.target.value)}/></label>
      <div className="grade-actions">
        {position>0 && <button type="button" className="text-button" onClick={()=>onBack({...round,choices,note})}>Previous task</button>}
        <button disabled={!choices.overall} type="submit" className="button primary">{position+1<size?'Next task':'Reveal results'} <ArrowRight size={16}/></button>
      </div>
    </form>
  </section>;
}

function exportResults(results) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(results,null,2)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href=url; link.download='whichdraft-grades.json'; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function Report({rounds, onReset, onAdd}) {
  const report=resultsFor(rounds);
  const { wins, neither } = report.totals.overall;
  const result = wins[0]===wins[1] ? (neither===rounds.length ? 'Neither draft' : 'Tie') : report.models[Number(wins[1]>wins[0])];
  const outcome = (item, choice) => choice==='tie'?'Tie':choice==='neither'?'Neither':item.displayed[Number(choice==='B')];
  const judge = choice => ({left:report.models[0], right:report.models[1], tie:'Tie', disagreement:'Graders disagree'})[choice];
  return <section className="grade-report">
    <h2>{result}</h2>
    <p>{rounds.length===1 ? 'Your choice on one prompt.' : 'You preferred ' + report.models[0] + ' on ' + wins[0] + ' of ' + rounds.length + ' prompts and ' + report.models[1] + ' on ' + wins[1] + '.'} The overall vote is separate from the individual checks.</p>
    <div className="ratings-table-wrap"><table className="ratings-table preference-table"><thead><tr><th>Wins by criterion</th>{report.models.map((name,i)=><th className="numeric" key={i}>{name}</th>)}<th className="numeric">Tie</th><th className="numeric">Neither</th><th className="numeric">Skipped</th></tr></thead>
      <tbody>{[['overall','Overall'],...criteria].map(([key,title])=>{
        const count=report.totals[key];
        return count.skipped===rounds.length ? null : <tr key={key}><th scope="row">{title}</th>{[...count.wins,count.tie,count.neither,count.skipped].map((n,i)=><td key={i} className="numeric" data-title={[...report.models,'Tie','Neither','Skipped'][i]}>{n}</td>)}</tr>;
      })}</tbody>
    </table></div>
    <div className="grade-actions">
      {!rounds[0].id && !rounds[0].generated && <button className="button primary" onClick={onAdd}>Add another prompt</button>}
      <button className="button" onClick={()=>exportResults(report)}><Download size={16}/> Download results</button>
      <button className="text-button" onClick={onReset}>New test</button>
    </div>
    <p className="grade-note">Results stay in this tab until you reload or start a new test. The JSON download includes the prompts, drafts and your notes.</p>
    <h3>Review the drafts</h3>
    {rounds[0].id && <p className="grade-note">Two AI graders also compared each pair. They saw the drafts in opposite orders. The graders were GPT 6 Astra and GPT 5.6 Sol, so a grader could favor its own writing.</p>}
    {report.decisions.map((item,i)=><details className="grade-review" key={i} open={rounds.length===1}>
      <summary>{i+1}. {item.task||item.prompt.slice(0,92)} · {outcome(item,item.choices.overall)}</summary>
      {item.verdict && <p>AI preference · {judge(item.verdict)}</p>}
      {item.note && <blockquote>{item.note}</blockquote>}
      <div className="grade-sides grade-read">{item.order.map((idx,side)=><article key={idx}>
        <h3>{labels[side]} · {item.labels[idx]}</h3><div className="blind-text">{item.drafts[idx]}</div>
        <DraftStats text={item.drafts[idx]} rules={item.rules} check={item.checks?.[idx]}/>
      </article>)}</div>
      <details><summary>Full prompt</summary><pre>{item.prompt}</pre></details>
    </details>)}
  </section>;
}

function Inputs({form,setForm,onStart,previous,onReturn}) {
  const [status, setStatus]=useState('');
  const [choosing, setChoosing]=useState(false);
  async function copyPrompt() {
    try { await navigator.clipboard.writeText(form.prompt); setStatus('Prompt copied.'); }
    catch { setStatus('Select the text in the prompt field to copy it.'); }
  }
  const sameName = form.names[0].trim().toLowerCase()===form.names[1].trim().toLowerCase();
  const identical = form.drafts[0].trim()===form.drafts[1].trim();
  const field = key => ({value:form[key],onChange:event=>setForm({...form,[key]:event.target.value})});
  const sideField = (key,i) => ({value:form[key][i],onChange:event=>setForm({...form,[key]:form[key].map((v,j)=>j===i?event.target.value:v)})});
  return <form className="paste-form" autoComplete="off" onSubmit={event=>{
    event.preventDefault();
    const {prompt,names,drafts,limit,required,forbidden}=form;
    if(!sameName && !identical) onStart([makeRound({prompt,labels:names.map(n=>n.trim()),drafts,rules:{limit,required,forbidden}})]);
  }}>
    <p>Use the same prompt for both models. Remove signatures or labels that give the writer away.</p>
    <details onToggle={e=>setChoosing(e.currentTarget.open)} className="grade-constraints">
      <summary>Use a prompt from the eight saved tasks</summary>
      {choosing && <label className="field">Test prompt
        <select value="" disabled={!!form.prompt.trim()} onChange={event=>{
          const task=data.cases.find(c=>c.id===event.target.value);
          if(task){setForm({...form,prompt:benchmarkPrompt(task),limit:String(task.outputs[0].mechanics.limit)});setStatus('Prompt and word limit loaded.');}
        }}>
          <option value="">Choose a task</option>
          {data.cases.map((task,i)=><option key={task.id} value={task.id}>{i+1}. {task.title}</option>)}
        </select>
        {form.prompt.trim() && <small>Clear the shared prompt to choose another task.</small>}
      </label>}
    </details>
    <label className="field">Shared prompt and source material<textarea rows={4} maxLength={50000} required value={form.prompt} onChange={e=>{setStatus('');field('prompt').onChange(e);}}/></label>
    {form.prompt.trim() && <div className="prompt-actions"><button type="button" className="text-button" onClick={copyPrompt}>Copy prompt</button><span role="status">{status}</span></div>}
    <div className="grade-sides">{[0,1].map(i=><section key={i}>
      <label className="field">Model or setup {i+1}<input maxLength={100} required readOnly={previous} {...sideField('names',i)}/></label>
      <label className="field">Response {i+1}<textarea rows={8} required maxLength={50000} {...sideField('drafts',i)}/></label>
    </section>)}</div>
    {sameName && form.names[0].trim() && <p role="alert">Use distinct labels so the scores can be attributed correctly.</p>}
    {identical && form.drafts[0].trim() && <p role="alert">These responses are identical. Paste a different response to compare.</p>}
    <details className="grade-constraints"><summary>Check a word limit or exact phrases</summary>
      <p>Phrase checks are case-sensitive. Put each phrase on its own line.</p>
      <label className="field">Maximum words<input type="number" min="1" max="50000" {...field('limit')}/></label>
      <div className="grade-sides">
        <label className="field">Required phrases<textarea maxLength={2000} rows={2} {...field('required')}/></label>
        <label className="field">Phrases to avoid<textarea maxLength={2000} rows={2} {...field('forbidden')}/></label>
      </div>
    </details>
    <div className="grade-actions">
      <button type="submit" className="button primary" disabled={sameName||identical||![form.prompt,...form.names,...form.drafts].every(item=>item.trim())}>Shuffle and grade</button>
      {previous && <button className="text-button" type="button" onClick={onReturn}>Back to results</button>}
    </div>
  </form>;
}

export default function Grade({ mode, setMode }) {
  const [rounds,setRounds]=useState([]);
  const [previous,setPrevious]=useState([]);
  const [position,setPosition]=useState(0);
  const [form,setForm]=useState(emptyForm);
  const [pair,setPair]=useState('astra-vs-sol');
  const [exiting,setExiting]=useState(false);
  const scroll=()=>window.scrollTo(0,0);
  function start(items){setRounds(items);setPosition(0);setExiting(false);scroll();}
  function move(item,step){
    setRounds(rounds.map((r,i)=>i===position?item:r));setPosition(position+step);setExiting(false);scroll();
  }
  function reset(){setPrevious([]);setForm(emptyForm);start([]);}
  const report = rounds.length>0 && position===rounds.length;
  const testing = !!rounds.length && !report;
  return <div className="grade-page">
    <section className="page-heading"><div>
      <h1>{report?'Your results.':testing?'Read the drafts.':'Blind writing test.'}</h1>
      {!report && !testing && <p>Read two drafts side by side. Pick a favorite before you see who wrote it.</p>}
    </div></section>
    {report ? <Report rounds={[...previous,...rounds]} onReset={reset} onAdd={()=>{
      setPrevious([...previous,...rounds]); setForm({...emptyForm,names:form.names}); start([]);
    }}/> : testing ? <>
      {exiting && <div className="grade-bar"><p>Leaving this test clears your choices.</p><button className="button" onClick={reset}>Discard test</button><button className="text-button" onClick={()=>setExiting(false)}>Keep grading</button></div>}
      <Ballot key={position} round={rounds[position]} position={position} size={rounds.length} onBack={item=>move(item,-1)} onSave={item=>move(item,1)}
        onExit={()=>rounds[0].id||rounds[0].generated?setExiting(true):start([])}/>
    </> : <>
      {!previous.length && <div className="eval-tabs" aria-label="Test type">
        <button aria-pressed={mode==='benchmark'} onClick={()=>setMode('benchmark')}>Try eight examples</button>
        <button aria-pressed={mode==='paste'} onClick={()=>setMode('paste')}>Paste your drafts</button>
        <button aria-pressed={mode==='generate'} onClick={()=>setMode('generate')}>Generate drafts</button>
      </div>}
      {mode==='generate' ? <Generate onStart={start}/> : mode==='paste' || previous.length ? <Inputs form={form} setForm={setForm} onStart={start} previous={!!previous.length}
        onReturn={()=>{setPosition(previous.length);setRounds(previous);setPrevious([]);scroll();}}/> :
        <div className="grade-start">
          <h2>Which draft would you send?</h2>
          <p>Read eight pairs of sales messages based on fictional scenarios. Decide how each writer handled a changing role, a customer objection and six other situations.</p>
          <label className="field">Choose a comparison<select value={pair} onChange={event=>setPair(event.target.value)}>
            {data.summary.comparisons.map(item=><option key={item.id} value={item.id}>
              {data.variants.find(v=>v.id===item.leftVariant).label} vs. {data.variants.find(v=>v.id===item.rightVariant).label}
            </option>)}
          </select></label>
          <button className="button primary" onClick={()=>start(benchmarkRounds(data,pair))}>Begin blind test <ArrowRight size={16}/></button>
          <p className="grade-note">Draft order is randomized independently for each task. You’ll see the model names, your choices and the AI graders’ combined verdict after the last round.</p>
        </div>}
      <p className="grade-note">Grading runs in this tab. Reloading clears your inputs and scores.</p>
    </>}
  </div>;
}

import { useMemo, useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { cardLabel, cardsFor, evaluate, runReport } from '../eval.js';

export const gameNames = { most: 'Most and least', duel: 'Duel', keep: 'Keep or cut' };
const percent = value => Math.round(value * 100) + '%';
const times = n => n === 1 ? '1 time' : n + ' times';

export function saveFile(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reading({ wins, ties, same, labels, leader, clear, tasks }) {
  const note = same ? ' ' + (same === 1 ? '1 task had' : same + ' tasks had') + ' identical drafts.' : '';
  if (!wins[0] && !wins[1]) return (ties ? 'No difference so far.' : 'Not compared yet.') + note;
  if (leader === null) return 'Even.' + note;
  if (clear) return 'Clear preference for ' + labels[leader] + '.' + note;
  return 'Leans ' + labels[leader] + '. ' + (tasks ? 'At this rate, about ' + tasks + ' tasks in total would settle it.' : 'At this rate, it would take over 200 tasks to settle.') + note;
}

function Checks({ checks, set }) {
  const { repeats, first, longer, judge, seconds, rushed } = checks;
  const rows = [
    repeats.total && ['Your consistency', 'You made the same call on ' + repeats.same + ' of ' + repeats.total + ' repeated rounds.' + (repeats.same < repeats.total ? ' Close calls can flip, so treat small leads with care.' : '')],
    first.total && ['Position', 'You picked the first draft on screen ' + first.picked + ' of ' + times(first.total) + '. Chance alone would give about ' + Math.round(first.expected) + '.'],
    longer.total && ['Length', 'The longer draft won ' + longer.picked + ' of ' + (longer.total === 1 ? '1 matchup.' : longer.total + ' matchups.')],
    judge.total && ['AI graders', 'You agreed with the AI graders on ' + judge.same + ' of ' + (judge.total === 1 ? '1 matchup' : judge.total + ' matchups') + ' where you both had a favorite.' + (set.judgeNote ? ' ' + set.judgeNote : '')],
    seconds !== null && ['Pace', 'Your typical round took ' + (seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)) + ' seconds.' + (rushed ? ' You voted on ' + (rushed === 1 ? '1 round' : rushed + ' rounds') + ' faster than most people can read the drafts.' : '')],
  ].filter(Boolean);
  return <dl className="checks">{rows.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>;
}

export default function Results({ set, run, onHome, canSave, quick }) {
  const { status, ranking, pairs, checks, why, rounds, tasks } = useMemo(() => evaluate(set, run), [set, run]);
  const [copied, setCopied] = useState('');
  const keep = run.mode === 'keep';
  const leader = ranking[0].label;
  const heading = { clear: leader + ' is your favorite.', leads: leader + ' leads so far.', even: 'No favorite yet.', empty: 'No matchups to score.' }[status];
  const lead = {
    clear: 'It beat every other writer by more than chance would explain.',
    leads: 'The lead is too small to rule out chance. The head to head shows how many tasks would settle it.',
    even: 'The top writers are level on these tasks.', empty: 'Play more rounds to compare the writers.',
  }[status];
  const copy = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(runReport(set, run), null, 2)); setCopied('Results copied.'); }
    catch { setCopied('Your browser blocked the copy.'); }
  };
  const duel = !keep && pairs.length === 1 ? pairs[0] : null, ahead = duel && duel.wins[1] > duel.wins[0] ? 1 : 0;
  const score = duel && `You picked ${duel.labels[ahead]} ${times(duel.wins[ahead])} and ${duel.labels[1 - ahead]} ${times(duel.wins[1 - ahead])}.${duel.ties ? ' ' + (duel.ties === 1 ? '1 was the same.' : duel.ties + ' were the same.') : ''}`;
  return <section className="game-results">
    <h1>{heading}</h1>
    {quick && score && <p className="tally">{score}</p>}
    <p>{lead}{!quick && ` You judged ${rounds} rounds across ${tasks} of ${set.tasks.length} tasks in ${gameNames[run.mode]}.`}</p>
    <div className="grade-actions">
      <button className="button primary" onClick={onHome}>Play again</button>
      {canSave && <button className="button" onClick={() => saveFile('whichdraft-grades.json', runReport(set, run))}><Download size={16}/> Download results</button>}
      <button className="button" onClick={copy}><Copy size={16}/> Copy results</button><span role="status">{copied}</span>
    </div>

    <details className="more-ways" open={!quick}><summary>How sure is this?</summary>
    <h2>{keep ? 'Share of drafts you kept' : 'Share of matchups won'}</h2>
    <p className="grade-note">The dot is your score. The line is the 95% range it could fall in with more tasks like these. {keep ? '' : 'A tie counts as half a win.'}</p>
    <div className="ranking">{ranking.map(row => <div className="rank" key={row.id}>
      <div><strong>{row.label}</strong><small>{row.tasks ? 'Range ' + percent(row.low) + ' to ' + percent(row.high) : 'No votes'}</small></div>
      <div className="plot" aria-hidden="true">{row.tasks > 0 && <><i style={{ left: percent(row.low), width: (row.high - row.low) * 100 + '%' }}/><b style={{ left: percent(row.share) }}/></>}</div>
      <span>{row.tasks ? percent(row.share) : ''}</span>
    </div>)}<div className="rank scale" aria-hidden="true"><div/><div className="ticks"><span>0%</span><span>50%</span><span>100%</span></div><span/></div></div>

    <h2>Head to head</h2>
    <div className="pairs">{pairs.map(pair => <div key={pair.a + pair.b}>
      <h3>{pair.labels[0]} vs. {pair.labels[1]}</h3>
      <p className="score">{pair.wins[0]} to {pair.wins[1]}{pair.ties > 0 && <small>{pair.ties === 1 ? '1 tie' : pair.ties + ' ties'}</small>}</p>
      <p>{reading(pair)}</p>
    </div>)}</div>
    <p className="grade-note">Each task counts once per matchup. A result is clear when an exact sign test, corrected for the number of matchups, puts chance below 5%.{keep && ' A draft wins a matchup when you kept it and cut the other.'}</p>

    <h2>How far to trust this</h2>
    <Checks checks={checks} set={set}/>

    {why.length > 0 && <><h2>Why you picked them</h2><dl className="checks">{why.map(item => <div key={item.id}><dt>{item.label}</dt><dd>{item.counts.map(([reason, n]) => reason + ' (' + n + ')').join(', ')}</dd></div>)}</dl></>}

    </details>

    <h2>Every round</h2>
    {run.votes.map((vote, i) => {
      const round = run.rounds[i], task = set.tasks.find(item => item.id === round.task);
      const mark = key => 'like' in vote ? (vote.like ? 'Kept' : 'Cut') : vote.tie ? '' : key === vote.best ? (round.cards.length > 2 ? 'Most' : 'Picked') : key === vote.worst && round.cards.length > 2 ? 'Least' : '';
      const result = 'like' in vote ? (vote.like ? 'Kept ' : 'Cut ') + cardLabel(set, task, round.cards[0]) : vote.tie ? 'No difference' : cardLabel(set, task, vote.best);
      return <details className="grade-review" key={i}>
        <summary>{i + 1}. {task.title} <strong>{result}</strong>{round.repeat !== undefined && ' (repeat of round ' + (round.repeat + 1) + ', not counted)'}</summary>
        <div className={'game-cards of-' + round.cards.length}>{round.cards.map(key => <article key={key} className={{ Most: 'more', Picked: 'more', Kept: 'more', Least: 'less', Cut: 'less' }[mark(key)]}>
          <h3>{cardLabel(set, task, key)}{mark(key) && <b>{mark(key)}</b>}</h3><div className="blind-text">{cardsFor(set, task).find(card => card.key === key).text}</div>
        </article>)}</div>
        <details><summary>Full prompt</summary><pre>{task.prompt}</pre></details>
      </details>;
    })}
  </section>;
}

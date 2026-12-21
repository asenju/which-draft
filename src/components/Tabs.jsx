const tabs = [['game', 'Quick game'], ['benchmark', 'Detailed ballot'], ['paste', 'Paste your drafts'], ['generate', 'Generate drafts']];

export default function Tabs({ mode, setMode }) {
  return <div className="eval-tabs" role="group" aria-label="Test type">{tabs.map(([id, name]) =>
    <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>{name}</button>)}</div>;
}

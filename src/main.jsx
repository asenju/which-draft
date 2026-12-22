import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import Game from './components/Game.jsx';
import Grade from './components/Grade.jsx';
import Tabs from './components/Tabs.jsx';
import data from './examples.json';
import { exampleSet } from './eval.js';
import { localStore } from './store.js';
import './styles.css';
import './grading.css';
import './game.css';

const examples = exampleSet(data);
const store = localStore();

function App() {
  const [mode, setMode] = useState('game');
  const [newSet, setNewSet] = useState(null);
  return <div className="app-shell">
    <header>
      <div className="header-inner">
        <div className="wordmark"><img src="/favicon.svg" width="32" height="32" alt="" />Which Draft</div>
        <span>Blind writing tests</span>
      </div>
    </header>
    <main>
      {mode === 'game' && <Game tabs={<Tabs mode={mode} setMode={setMode} />} examples={examples} store={store} newSet={newSet} />}
      <div hidden={mode === 'game'}><Grade mode={mode} setMode={next => { setNewSet(null); setMode(next); }} onSet={set => { setNewSet(set); setMode('game'); }} /></div>
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

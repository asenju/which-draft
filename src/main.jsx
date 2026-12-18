import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import Grade from './components/Grade.jsx';
import './styles.css';
import './grading.css';

function App() {
  const [mode, setMode] = useState('benchmark');
  return <div className="app-shell">
    <header>
      <div className="header-inner">
        <div className="wordmark"><img src="/favicon.svg" width="32" height="32" alt="" />Which Draft</div>
        <span>Blind writing tests</span>
      </div>
    </header>
    <main><Grade mode={mode} setMode={setMode} /></main>
  </div>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

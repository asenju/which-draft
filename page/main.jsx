import { createRoot } from 'react-dom/client';
import Game from '../src/components/Game.jsx';
import data from '../src/examples.json';
import icon from '../public/favicon.svg?raw';
import { exampleSet } from '../src/eval.js';
import { pageStore } from './store.js';
import '../src/styles.css';
import '../src/grading.css';
import '../src/game.css';

// A build can bundle its own set. It then plays first, and the saved examples stay under More options.
const examples = exampleSet(data), bundled = __SET__;
const store = pageStore();
const hot = window.claude?.hot;
let view = null;
const onView = id => { view = id; };

function start(state) {
  createRoot(document.getElementById('root')).render(<div className="app-shell">
    <header><div className="header-inner">
      <div className="wordmark"><img src={'data:image/svg+xml,' + encodeURIComponent(icon)} width="32" height="32" alt=""/>Which Draft</div>
      <div className="page-tools"><claude-people/><claude-comment/><claude-share/></div>
    </div></header>
    <main><Game quick examples={bundled || examples} extra={bundled ? examples : null} store={store} canSave={false} startOn={state?.view ?? null} onView={onView}/></main>
  </div>);
}
// A new version reloads open pages. Return the player to the game they had open.
hot?.snapshot?.(() => ({ view }));
if (hot?.ready) hot.ready(start); else start(hot?.data);

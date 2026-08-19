import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { getState, live } from './state/gameStore.js';
import './index.css';

// Uncaught errors inside the render loop are easy to miss otherwise.
window.addEventListener('error', (e) =>
  console.error('[pokelab] uncaught', e.message, e.error?.stack),
);
window.addEventListener('unhandledrejection', (e) =>
  console.error('[pokelab] rejection', e.reason?.message ?? e.reason, e.reason?.stack),
);

if (import.meta.env.DEV) {
  // Handy from the console: __pokelab.live.positions, __pokelab.getState().
  (window as unknown as Record<string, unknown>).__pokelab = { live, getState };
}

// Deliberately not wrapped in StrictMode: its double-mount runs the WebGL
// disposal cleanups against objects the second mount then reuses, which kills
// the render loop. The 3D scene keeps its own lifecycle discipline instead.
createRoot(document.getElementById('root')!).render(<App />);

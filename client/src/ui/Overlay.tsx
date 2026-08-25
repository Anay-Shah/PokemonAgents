import { useEffect } from 'react';
import { mapById } from '../lab/maps/index.js';
import { actions, useStore } from '../state/gameStore.js';
import { PartyBar } from './PartyBar.js';
import { ActivityFeed } from './ActivityFeed.js';
import { Textbox } from './Textbox.js';
import { Chalkboard } from './Chalkboard.js';
import { DexPanel } from './DexPanel.js';
// import { Minimap } from './Minimap.js';
import { PokemonLegend } from './PokemonLegend.js';
import { InteractPrompt } from './InteractPrompt.js';
import { MapSwitch } from './MapSwitch.js';
import { ViewModeFlash } from './ViewMode.js';
import './overlay.css';

export function Overlay(): React.JSX.Element {
  const { connected, agents, dialogue, chalkboardOpen, mapId } = useStore();

  // B key opens Oak's PC (chalkboard) from anywhere in the world.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (chalkboardOpen || dialogue) return;
      if (e.key !== 'b' && e.key !== 'B') return;
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'canvas') return;
      actions.openChalkboard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chalkboardOpen, dialogue]);

  return (
    <div className="overlay">
      <div className="overlay__topbar frlg-box">
        <span className="overlay__title">{mapById(mapId).label}</span>
        <span className={`overlay__status overlay__status--${connected ? 'on' : 'off'}`}>
          {connected
            ? `${agents.size} TRAINER${agents.size === 1 ? '' : 'S'}`
            : 'DISCONNECTED'}
        </span>
      </div>

      <MapSwitch />
      <PartyBar />
      <ActivityFeed />
      <DexPanel />
      {/* <Minimap /> */}
      <PokemonLegend />
      <ViewModeFlash />
      {!dialogue && !chalkboardOpen && <InteractPrompt />}
      <Textbox />
      <Chalkboard />

      {!dialogue && !chalkboardOpen && (
        <div className="overlay__help frlg-box">
          <span><b>WASD</b> MOVE</span>
          <span><b>SPACE</b> TALK</span>
          <span><b>B</b> OAK&apos;S PC</span>
          <span><b>DRAG</b> LOOK</span>
          <span><b>WHEEL</b> ZOOM</span>
          <span><b>Q/E</b> SPIN</span>
          <span><b>F</b> FOLLOW</span>
          <span><b>F5</b> VIEW</span>
        </div>
      )}
    </div>
  );
}

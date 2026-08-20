import { mapById } from '../lab/maps/index.js';
import { useStore } from '../state/gameStore.js';
import { PartyBar } from './PartyBar.js';
import { ActivityFeed } from './ActivityFeed.js';
import { Textbox } from './Textbox.js';
import { DexPanel } from './DexPanel.js';
import { Minimap } from './Minimap.js';
import { InteractPrompt } from './InteractPrompt.js';
import { MapSwitch } from './MapSwitch.js';
import { ViewModeFlash } from './ViewMode.js';
import './overlay.css';

/**
 * The React layer that sits on top of the 3D canvas: party bar, battle-log
 * activity feed, Pokedex-style detail panel, minimap and dialogue box, all
 * styled after the FireRed/LeafGreen menus.
 */
export function Overlay(): React.JSX.Element {
  const { connected, agents, dialogue, mapId } = useStore();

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
      <Minimap />
      <ViewModeFlash />
      {!dialogue && <InteractPrompt />}
      <Textbox />

      {!dialogue && (
        <div className="overlay__help frlg-box">
          <span>
            <b>WASD</b> MOVE
          </span>
          <span>
            <b>SPACE</b> TALK
          </span>
          <span>
            <b>DRAG</b> LOOK
          </span>
          <span>
            <b>WHEEL</b> ZOOM
          </span>
          <span>
            <b>Q/E</b> SPIN
          </span>
          <span>
            <b>F</b> FOLLOW
          </span>
          <span>
            <b>F5</b> VIEW
          </span>
        </div>
      )}
    </div>
  );
}

import { useStore } from '../state/gameStore.js';
import { PartyBar } from './PartyBar.js';
import { ActivityFeed } from './ActivityFeed.js';
import { Textbox } from './Textbox.js';
import { DexPanel } from './DexPanel.js';
import { Minimap } from './Minimap.js';
import { InteractPrompt } from './InteractPrompt.js';
import './overlay.css';

/**
 * The React layer that sits on top of the 3D canvas: party bar, battle-log
 * activity feed, Pokedex-style detail panel, minimap and dialogue box, all
 * styled after the FireRed/LeafGreen menus.
 */
export function Overlay(): React.JSX.Element {
  const { connected, agents, dialogue } = useStore();

  return (
    <div className="overlay">
      <div className="overlay__topbar frlg-box">
        <span className="overlay__title">OAK&apos;S LAB</span>
        <span className={`overlay__status overlay__status--${connected ? 'on' : 'off'}`}>
          {connected
            ? `${agents.size} TRAINER${agents.size === 1 ? '' : 'S'}`
            : 'DISCONNECTED'}
        </span>
      </div>

      <PartyBar />
      <ActivityFeed />
      <DexPanel />
      <Minimap />
      {!dialogue && <InteractPrompt />}
      <Textbox />

      {!dialogue && (
        <div className="overlay__help frlg-box">
          WASD/ARROWS MOVE · SPACE TALK · DRAG LOOK · WHEEL ZOOM · F FOLLOW
        </div>
      )}
    </div>
  );
}

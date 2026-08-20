import { MAPS, type MapId } from '../lab/maps/index.js';
import { actions, useStore } from '../state/gameStore.js';

/**
 * Where you are watching from.
 *
 * Strictly a change of scenery: the same sessions, the same trainers and the
 * same six-Pokemon party, standing at whatever that map uses for a bookshelf.
 * Nothing is gained or lost by picking one over the other.
 */
export function MapSwitch(): React.JSX.Element {
  const { mapId } = useStore();

  return (
    <div className="mapswitch frlg-box" role="group" aria-label="Map">
      {MAPS.map((map) => (
        <button
          key={map.id}
          type="button"
          className={`mapswitch__option${map.id === mapId ? ' is-active' : ''}`}
          aria-pressed={map.id === mapId}
          onClick={() => actions.setMap(map.id as MapId)}
        >
          {map.label}
        </button>
      ))}
    </div>
  );
}

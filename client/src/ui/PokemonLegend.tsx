/**
 * Type → action legend.
 *
 * Each of the six permanent stations maps to one primary type. The champion's
 * Pokémon sprite serves as the visual anchor, but the label shows the type so
 * any trainer at that station — champion or NPC — makes instant sense.
 */
const LEGEND_ENTRIES = [
  { dex: 25,  type: 'ELECTRIC', color: '#F8D030', action: 'READ FILES'    },
  { dex: 6,   type: 'FIRE',     color: '#F08030', action: 'EDIT CODE'     },
  { dex: 9,   type: 'WATER',    color: '#6890F0', action: 'RUN COMMANDS'  },
  { dex: 3,   type: 'GRASS',    color: '#78C850', action: 'BROWSE WEB'    },
  { dex: 94,  type: 'GHOST',    color: '#A890F0', action: 'GIT OPS'       },
  { dex: 65,  type: 'PSYCHIC',  color: '#F85888', action: 'THINK'         },
] as const;

export function PokemonLegend(): React.JSX.Element {
  return (
    <div className="pklegend frlg-box">
      <div className="pklegend__title">TYPE GUIDE</div>
      <ul className="pklegend__list">
        {LEGEND_ENTRIES.map((entry) => (
          <li key={entry.dex} className="pklegend__item">
            <img
              className="pklegend__sprite"
              src={`/assets/pokemon/${entry.dex}.png`}
              alt=""
            />
            <span className="pklegend__type" style={{ color: entry.color }}>
              {entry.type}
            </span>
            <span className="pklegend__action">{entry.action}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

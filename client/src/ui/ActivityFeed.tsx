import { speciesForActivity } from '@pokelab/shared';
import { useStore } from '../state/gameStore.js';

/**
 * The battle log: "CHAMPION's PIKACHU used READ on labMap.ts!"
 *
 * Reading a stream of tool calls as attack messages is the cheapest way to make
 * a terminal's worth of activity legible at a glance.
 */
export function ActivityFeed(): React.JSX.Element {
  const { feed, agents } = useStore();

  return (
    <div className="feed frlg-box">
      <div className="feed__title">FIELD LOG</div>
      <ul className="feed__list">
        {feed.slice(0, 14).map((event) => {
          const agent = agents.get(event.agentId);
          const species = agent
            ? speciesForActivity(event.activity, agent.id, agent.isPrimary)
            : null;

          return (
            <li key={`${event.id}-${event.ts}`} className="feed__item">
              {agent && <span className="feed__trainer">{agent.trainerClass}&apos;s </span>}
              <span className="feed__mon">{species?.name ?? 'POKéMON'}</span> used{' '}
              <span className="feed__tool">{event.tool.toUpperCase()}</span>
              {event.target ? (
                <>
                  {' '}
                  on <span className="feed__target">{event.target}</span>
                </>
              ) : null}
              !
            </li>
          );
        })}
        {feed.length === 0 && <li className="feed__item feed__item--quiet">All quiet…</li>}
      </ul>
    </div>
  );
}

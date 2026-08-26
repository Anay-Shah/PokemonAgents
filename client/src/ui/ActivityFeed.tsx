import { useState } from 'react';
import { speciesForActivity } from '@agentshell/shared';
import { useStore } from '../state/gameStore.js';

/**
 * The battle log: "CHAMPION's PIKACHU used READ on labMap.ts!"
 *
 * Reading a stream of tool calls as attack messages is the cheapest way to make
 * a terminal's worth of activity legible at a glance.
 */
export function ActivityFeed(): React.JSX.Element {
  const { feed, agents } = useStore();
  const [expanded, setExpanded] = useState(false);

  const rows = feed.map((event) => {
    const agent = agents.get(event.agentId);
    const species = agent
      ? speciesForActivity(event.activity, agent.id, agent.isPrimary)
      : null;
    return { event, agent, species };
  });

  const renderRow = (
    { event, agent, species }: (typeof rows)[number],
    className: string,
  ): React.JSX.Element => (
    <li key={`${event.id}-${event.ts}`} className={className}>
      {agent && <span className="feed__trainer">{agent.trainerClass}&apos;s </span>}
      <span className="feed__mon">{species?.name ?? 'POKéMON'}</span> used{' '}
      <span className="feed__tool">{event.tool.toUpperCase()}</span>
      {event.target ? (
        <> on <span className="feed__target">{event.target}</span></>
      ) : null}
      !
    </li>
  );

  return (
    <>
      <div className="feed frlg-box">
        <div
          className="feed__title feed__title--clickable"
          onClick={() => setExpanded(true)}
          title="Click to expand"
        >
          FIELD LOG ▸
        </div>
        <ul className="feed__list">
          {rows.slice(0, 14).map((row) => renderRow(row, 'feed__item'))}
          {feed.length === 0 && <li className="feed__item feed__item--quiet">All quiet…</li>}
        </ul>
      </div>

      {expanded && (
        <div className="feed-modal" onClick={() => setExpanded(false)}>
          <div className="feed-modal__panel frlg-box" onClick={(e) => e.stopPropagation()}>
            <div className="feed-modal__header">
              <span className="feed__title">FIELD LOG</span>
              <button className="feed-modal__close" onClick={() => setExpanded(false)}>✕</button>
            </div>
            <ul className="feed-modal__list">
              {rows.map((row) => renderRow(row, 'feed-modal__item'))}
              {feed.length === 0 && (
                <li className="feed-modal__item feed__item--quiet">All quiet…</li>
              )}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}

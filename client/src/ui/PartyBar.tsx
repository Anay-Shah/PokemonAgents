import {
  ACTIVITY_LABEL,
  activeTeam,
  badgeProgress,
  badgesForToolCalls,
  levelForStats,
  type AgentState,
} from '@agentshell/shared';
import { actions, useStore } from '../state/gameStore.js';

/**
 * The trainer roster: one row per Claude Code session, showing who they are,
 * what they're working on, and which Pokemon they currently have out.
 */
const ROSTER_LIMIT = 6;

export function PartyBar(): React.JSX.Element {
  const { agents, selectedId, celebrating } = useStore();

  // Primary session first, then busiest.
  const roster = [...agents.values()]
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return b.stats.toolCalls - a.stats.toolCalls;
    })
    .slice(0, ROSTER_LIMIT);

  return (
    <div className="party">
      {roster.map((agent) => (
        <TrainerRow
          key={agent.id}
          agent={agent}
          selected={selectedId === agent.id}
          celebrating={celebrating.has(agent.id)}
        />
      ))}
      {roster.length === 0 && (
        <div className="party__empty frlg-box">
          NO TRAINERS IN THE LAB.
          <br />
          START A CLAUDE CODE SESSION.
        </div>
      )}
    </div>
  );
}

function TrainerRow({
  agent,
  selected,
  celebrating,
}: {
  agent: AgentState;
  selected: boolean;
  celebrating: boolean;
}): React.JSX.Element {
  const team = activeTeam(agent);
  const working = team.filter((m) => m.awake).sort((a, b) => b.lastUsed - a.lastUsed);
  const badges = badgesForToolCalls(agent.stats.toolCalls);

  const classes = [
    'party__slot',
    'frlg-box',
    selected ? 'is-selected' : '',
    celebrating ? 'is-celebrating' : '',
    agent.isPrimary ? 'is-primary' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type="button" className={classes} onClick={() => actions.select(agent.id)}>
      <div className="party__mon">
        {team.map((entry) => (
          <img
            key={`${entry.activity}-${entry.species.dex}`}
            className={`party__sprite ${entry.awake ? '' : 'is-asleep'}`}
            src={`/assets/pokemon/${entry.species.dex}.png`}
            alt={entry.species.name}
            title={
              entry.awake
                ? `${entry.species.name} — ${ACTIVITY_LABEL[entry.activity]}`
                : `${entry.species.name} — asleep`
            }
          />
        ))}
      </div>

      <div className="party__info">
        <div className="party__name">
          <span>{agent.trainerClass}</span>
          <span className="party__level">Lv{levelForStats(agent.stats.toolCalls)}</span>
        </div>
        <div className="party__project" title={agent.sessionName ?? agent.cwd}>
          {agent.sessionName ?? agent.projectName}
        </div>
        <div className="expbar" title={`${agent.stats.toolCalls} tool calls`}>
          <div
            className="expbar__fill"
            style={{ width: `${badgeProgress(agent.stats.toolCalls) * 100}%` }}
          />
        </div>
        <div className="party__activity">
          {working.length > 0
            ? `${working[0].species.name} ${ACTIVITY_LABEL[working[0].activity]}`
            : 'whole team is napping'}
          {working.length > 1 && ` +${working.length - 1}`}
        </div>
        {badges > 0 && (
          <div className="party__badges" title={`${badges} badges`}>
            {'◆'.repeat(badges)}
          </div>
        )}
      </div>
    </button>
  );
}

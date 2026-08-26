import {
  ACTIVITY_LABEL,
  BADGE_THRESHOLDS,
  activeTeam,
  awakeTeam,
  badgesForToolCalls,
  levelForStats,
} from '@agentshell/shared';
import { actions, useStore } from '../state/gameStore.js';

/**
 * Trainer card for the selected session: who they are, what they're working on,
 * which Pokemon is out, and the last few tools they used.
 */
export function DexPanel(): React.JSX.Element | null {
  const { agents, selectedId } = useStore();
  if (!selectedId) return null;

  const agent = agents.get(selectedId);
  if (!agent) return null;

  const team = activeTeam(agent);
  const lead = awakeTeam(agent)[0];
  const badges = badgesForToolCalls(agent.stats.toolCalls);
  const uptime = formatDuration(Date.now() - agent.stats.startedAt);

  return (
    <div className="dex frlg-box">
      <button
        type="button"
        className="dex__close"
        onClick={() => actions.select(null)}
        aria-label="Close"
      >
        ×
      </button>

      <div className="dex__head">
        {lead ? (
          <img className="dex__sprite" src={`/assets/pokemon/${lead.species.dex}.png`} alt="" />
        ) : (
          <div className="dex__sprite dex__sprite--empty">●</div>
        )}
        <div>
          <div className="dex__no">TRAINER CARD</div>
          <div className="dex__name">{agent.trainerClass}</div>
          <div className="dex__level">Lv. {levelForStats(agent.stats.toolCalls)}</div>
        </div>
      </div>

      <div className="dex__team">
        {team.map((member) => (
          <span
            key={`${member.activity}-${member.species.dex}`}
            className={`dex__teamMember ${member.awake ? '' : 'is-asleep'}`}
          >
            <img src={`/assets/pokemon/${member.species.dex}.png`} alt="" />
            <span>{member.species.name}</span>
            <em>{member.awake ? ACTIVITY_LABEL[member.activity] : 'asleep'}</em>
          </span>
        ))}
      </div>

      <div className="dex__badges">
        {BADGE_THRESHOLDS.map((threshold, i) => (
          <span
            key={threshold}
            className={`dex__badge ${i < badges ? 'is-earned' : ''}`}
            title={`${threshold} tool calls`}
          >
            ◆
          </span>
        ))}
      </div>

      <dl className="dex__stats">
        <Row label="DOING" value={ACTIVITY_LABEL[agent.activity].toUpperCase()} />
        {agent.sessionName && <Row label="SESSION" value={agent.sessionName} />}
        <Row label="PROJECT" value={agent.projectName} />
        {agent.helpers > 0 && <Row label="HELPERS" value={`${agent.helpers} OUT`} />}
        {agent.model && <Row label="MODEL" value={agent.model} />}
        <Row label="MOVES" value={String(agent.stats.toolCalls)} />
        <Row label="EDITS" value={String(agent.stats.filesEdited)} />
        <Row label="TOKENS" value={compact(agent.stats.tokens)} />
        <Row label="TIME" value={uptime} />
        <Row label="STATE" value={agent.sessionOpen ? 'RUNNING' : 'UNCONFIRMED'} />
      </dl>

      {agent.currentTarget && (
        <div className="dex__target">
          ON: <span>{agent.currentTarget}</span>
        </div>
      )}

      <div className="dex__recent">
        {agent.recent.slice(0, 5).map((e) => (
          <span key={`${e.id}-${e.ts}`} className="dex__chip">
            {e.tool}
          </span>
        ))}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <>
      <dt>{label}</dt>
      <dd title={value}>{value}</dd>
    </>
  );
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

import type { Activity, AgentState } from './types.js';
import { speciesForActivity, type SpeciesEntry } from './species.js';

/**
 * Which Pokemon a trainer has on the field, and which of them are awake.
 *
 * Every trainer keeps a full party out at all times, one Pokemon per kind of
 * work, each standing at the station it belongs to. A Pokemon whose work is
 * happening right now is awake and busy; the rest doze at their posts.
 *
 * That makes the lab readable at a glance in two directions at once: which
 * stations exist and what they are for, and which of them are actually in use.
 *
 * The rule lives here so the 3D scene and the UI panels cannot disagree.
 */

/**
 * How long a Pokemon stays awake after its last use.
 *
 * Matched to the server's idle threshold so the two agree: once a session has
 * been quiet long enough to count as idle, its whole party is asleep.
 */
export const LINGER_MS = 45_000;

/**
 * The permanent party - six, as a party should be.
 *
 * `spawning` is deliberately absent: Squirtle stays "in the PC" and is only
 * withdrawn when the session actually calls for help, which keeps the party at
 * six and makes a subagent arriving an event rather than background furniture.
 */
export const PARTY_ACTIVITIES: Activity[] = [
  'reading',
  'editing',
  'bash',
  'web',
  'git',
  'thinking',
];

export interface TeamMember {
  activity: Activity;
  species: SpeciesEntry;
  /** When this kind of work was last done, or 0 if never. */
  lastUsed: number;
  /** False when dozing at its station. */
  awake: boolean;
}

/** Most recent use of each kind of work, from the event ring buffer. */
function lastUsedByActivity(agent: AgentState, now: number): Map<Activity, number> {
  const newest = new Map<Activity, number>();

  for (const event of agent.recent) {
    const previous = newest.get(event.activity) ?? 0;
    if (event.ts > previous) newest.set(event.activity, event.ts);
  }

  // Whatever it is doing right now always counts, even if the ring buffer has
  // already rolled past it.
  if (agent.activity !== 'idle' && agent.activity !== 'waiting') {
    newest.set(agent.activity, now);
  }

  return newest;
}

export function activeTeam(agent: AgentState, now = Date.now()): TeamMember[] {
  const newest = lastUsedByActivity(agent, now);
  const cutoff = now - LINGER_MS;
  const team: TeamMember[] = [];

  for (const activity of PARTY_ACTIVITIES) {
    const species = speciesForActivity(activity, agent.id, agent.isPrimary);
    if (!species) continue;
    const lastUsed = newest.get(activity) ?? 0;
    team.push({ activity, species, lastUsed, awake: lastUsed >= cutoff });
  }

  // Squirtle joins the field only while help is actually out: for as long as
  // subagents are running, or briefly after the call that summoned them.
  const spawnUsed = agent.helpers > 0 ? now : (newest.get('spawning') ?? 0);
  if (spawnUsed >= cutoff) {
    const species = speciesForActivity('spawning', agent.id, agent.isPrimary);
    if (species) {
      team.push({ activity: 'spawning', species, lastUsed: spawnUsed, awake: true });
    }
  }

  return team;
}

/** Just the ones currently working, most recent first. */
export function awakeTeam(agent: AgentState, now = Date.now()): TeamMember[] {
  return activeTeam(agent, now)
    .filter((m) => m.awake)
    .sort((a, b) => b.lastUsed - a.lastUsed);
}

import { EventEmitter } from 'node:events';
import path from 'node:path';
import {
  type AgentState,
  type Activity,
  type ToolEvent,
  badgesForToolCalls,
  trainerClassFor,
  trainerLookForId,
} from '@agentshell/shared';
import type { LiveSession } from '../watchers/sessionRegistry.js';

/**
 * No event for this long -> the trainer stops working and stands idle.
 * Kept in step with LINGER_MS in shared/src/team.ts, so going idle and having
 * the last Pokemon recalled happen together.
 */
const IDLE_AFTER_MS = 45_000;
/**
 * Grace window for reconcileLive: a session seen this recently will not be
 * evicted even if a single lsof poll misses it. Covers the race where a new
 * claude process spawns in the same CWD just as the poll fires, temporarily
 * displacing the champion's transcript in the N-newest-files heuristic.
 * Two poll intervals (2 × 8 s) is enough headroom without letting dead
 * sessions linger noticeably.
 */
const RECONCILE_GRACE_MS = 16_000;
/**
 * Fallback despawn for sessions we cannot observe properly.
 *
 * Sessions that reported a SessionStart hook are known to be alive and are
 * never aged out - only sessions discovered purely from transcript files, where
 * going quiet is genuinely indistinguishable from having exited, use this. It
 * is deliberately generous: a session you left open while reading something
 * should not vanish.
 */
const STALE_AFTER_MS = 20 * 60_000;
/** How many recent tool calls to keep per trainer for the dialogue box. */
const RECENT_LIMIT = 8;
/**
 * How long a subagent may run before we assume it is gone.
 *
 * SubagentStop is not a reliable partner to SubagentStart - it sometimes fires
 * several times over, and sometimes not at all for an agent that has clearly
 * finished. Matching by id handles the duplicates; this handles the omissions,
 * so a dropped stop cannot strand Squirtle on the ball table forever. Generous
 * enough that a genuinely long-running subagent is never cut short.
 */
const HELPER_TTL_MS = 10 * 60_000;

export interface AgentSeed {
  id: string;
  configDir: string;
  cwd: string;
  model?: string;
}

export interface IncomingEvent extends AgentSeed {
  /** `tool_use_id` when available; used to dedupe hooks against JSONL. */
  eventId?: string;
  tool: string;
  target?: string;
  activity: Activity;
  ts?: number;
  tokens?: number;
  /** Set when the hook already knows the call failed. */
  isError?: boolean;
}

type Events = {
  update: [AgentState];
  event: [ToolEvent];
  despawn: [string];
  badge: [{ id: string; badges: number }];
};

/**
 * Owns the live roster. Both the JSONL watcher and the hook endpoint feed it;
 * it dedupes, assigns trainer identity, ages agents out, and emits deltas that
 * the WebSocket layer forwards to the browser.
 */
export class AgentStateManager extends EventEmitter<Events> {
  private agents = new Map<string, AgentState>();
  /** Recently seen event ids, so a hook and a JSONL line don't double-count. */
  private seenEventIds = new Map<string, number>();
  /** The session that fields Ash's team. Held until it actually ends. */
  private primaryId: string | null = null;
  /**
   * Set to true when the champion exits while other sessions are still running.
   * Prevents recomputePrimary from transferring the champion title to any
   * existing session. Cleared only when all sessions have gone (fresh start).
   */
  private championLeft = false;
  /** Session id -> its running subagents, each with the time it started. */
  private helperIds = new Map<string, Map<string, number>>();
  private sweepTimer?: NodeJS.Timeout;

  start(): void {
    this.sweepTimer = setInterval(() => this.sweep(), 2_000);
    this.sweepTimer.unref?.();
  }

  stop(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  list(): AgentState[] {
    return [...this.agents.values()];
  }

  get(id: string): AgentState | undefined {
    return this.agents.get(id);
  }

  /**
   * Flag a tool call that came back as an error.
   *
   * The transcript reports the failure on a later line than the call itself, so
   * the activity is recovered from the recent ring buffer by `tool_use_id`. An
   * id we no longer hold - the buffer is short - falls back to whatever the
   * agent is doing now, which is the right station often enough to be worth
   * showing rather than dropping the error on the floor.
   */
  markToolError(sessionId: string, toolUseId: string): void {
    const agent = this.agents.get(sessionId);
    if (!agent) return;

    const match = agent.recent.find((e) => e.id === toolUseId);
    if (match) match.isError = true;

    agent.lastErrorAt = Date.now();
    agent.lastErrorActivity = match?.activity ?? agent.activity;
    this.emit('update', agent);
  }

  /** Register a session with no activity yet (SessionStart hook, new JSONL file). */
  ensure(seed: AgentSeed): AgentState {
    const existing = this.agents.get(seed.id);
    if (existing) {
      // Later sources may know things the first one didn't.
      if (!existing.model && seed.model) existing.model = seed.model;
      return existing;
    }

    // Provisional; recomputePrimary settles it once the agent is in the map.
    const isPrimary = false;
    const look = trainerLookForId(seed.id, isPrimary);
    const now = Date.now();

    const agent: AgentState = {
      id: seed.id,
      helpers: 0,
      configDir: seed.configDir,
      cwd: seed.cwd,
      projectName: path.basename(seed.cwd) || seed.cwd,
      model: seed.model,
      trainerLook: look,
      trainerClass: trainerClassFor(look),
      isPrimary,
      activity: 'idle',
      stats: { toolCalls: 0, filesEdited: 0, tokens: 0, startedAt: now },
      recent: [],
      lastEventAt: now,
      lastSeenAt: now,
      status: 'active',
      sessionOpen: false,
    };

    this.agents.set(agent.id, agent);
    this.recomputePrimary();
    this.emit('update', agent);
    return agent;
  }

  /** SessionStart / SubagentStart: the session is now known to be alive. */
  open(seed: AgentSeed): void {
    const agent = this.ensure(seed);
    agent.sessionOpen = true;
    agent.status = 'active';
    agent.lastSeenAt = Date.now();
    this.emit('update', agent);
  }

  /**
   * Any sign of life short of running a tool - a chat message, a transcript
   * write. Keeps the session from ageing out without pretending it is working,
   * so the trainer stays in the lab but still stands idle.
   */
  touch(seed: AgentSeed): void {
    const before = this.agents.get(seed.id);
    const agent = this.ensure(seed);
    agent.lastSeenAt = Date.now();
    // Creating it already emitted an update; avoid a second one per line.
    if (before) this.emit('update', agent);
  }

  applyEvent(incoming: IncomingEvent): void {
    const ts = incoming.ts ?? Date.now();

    if (incoming.eventId) {
      if (this.seenEventIds.has(incoming.eventId)) return;
      this.seenEventIds.set(incoming.eventId, ts);
    }

    const agent = this.ensure(incoming);
    const badgesBefore = badgesForToolCalls(agent.stats.toolCalls);

    agent.activity = incoming.activity;
    agent.currentTool = incoming.tool;
    agent.currentTarget = incoming.target;
    agent.lastEventAt = ts;
    agent.lastSeenAt = Date.now();
    agent.status = 'active';
    agent.stats.toolCalls += 1;
    if (incoming.isError) {
      agent.lastErrorAt = ts;
      agent.lastErrorActivity = incoming.activity;
    }
    if (incoming.activity === 'editing') agent.stats.filesEdited += 1;
    if (incoming.tokens) agent.stats.tokens += incoming.tokens;

    const event: ToolEvent = {
      id: incoming.eventId ?? `${agent.id}:${agent.stats.toolCalls}`,
      agentId: agent.id,
      tool: incoming.tool,
      target: incoming.target,
      activity: incoming.activity,
      ts,
      isError: incoming.isError,
    };
    agent.recent = [event, ...agent.recent].slice(0, RECENT_LIMIT);

    this.emit('event', event);

    const badgesAfter = badgesForToolCalls(agent.stats.toolCalls);
    if (badgesAfter > badgesBefore) {
      this.emit('badge', { id: agent.id, badges: badgesAfter });
    }

    this.emit('update', agent);
  }

  /**
   * Reconcile against the authoritative list of running sessions.
   *
   * Anything Claude Code reports is alive, however quiet, and is pinned open.
   * Any top-level session it does *not* report has exited, and goes immediately
   * rather than waiting out a staleness timer. Subagents never appear in that
   * listing, so they are left to SubagentStop and their parent.
   */
  reconcileLive(sessions: LiveSession[]): void {
    const liveIds = new Set(sessions.map((s) => s.sessionId));

    for (const session of sessions) {
      const agent = this.ensure({
        id: session.sessionId,
        configDir: '.claude',
        cwd: session.cwd,
      });
      agent.sessionOpen = true;
      agent.lastSeenAt = Date.now();
      if (session.name && agent.sessionName !== session.name) {
        agent.sessionName = session.name;
      }
      // The registry knows the real path; the transcript folder name is lossy.
      const project = path.basename(session.cwd) || session.cwd;
      if (agent.projectName !== project) {
        agent.projectName = project;
        agent.cwd = session.cwd;
      }
      if (session.startedAt && session.startedAt < agent.stats.startedAt) {
        agent.stats.startedAt = session.startedAt;
      }
      this.emit('update', agent);
    }

    const now = Date.now();
    for (const agent of [...this.agents.values()]) {
      if (liveIds.has(agent.id)) continue;
      // Don't evict a session that was active very recently — a single bad
      // lsof poll during a new session's startup can mis-identify the live set.
      if (now - agent.lastSeenAt < RECONCILE_GRACE_MS) continue;
      this.remove(agent.id);
    }

    // Real process start times have landed, so the title may need to move.
    this.recomputePrimary();
  }

  /**
   * The CHAMPION is the oldest running session - the one you have had open
   * longest, which is almost always the one you think of as "the main one".
   *
   * Derived rather than claimed first-come: on a cold start several sessions
   * register at once in arbitrary order, so first-seen could hand the title to
   * a terminal that happened to be scanned first. When the session registry is
   * available `startedAt` is the real process start time, which makes this
   * stable across server restarts.
   */
  private recomputePrimary(): void {
    // If the champion already left while others were running, don't hand the
    // title to anyone. The freeze clears only when all sessions are gone.
    if (this.championLeft) return;

    let winner: AgentState | undefined;
    for (const agent of this.agents.values()) {
      if (!winner || agent.stats.startedAt < winner.stats.startedAt) winner = agent;
    }

    if (winner?.id === this.primaryId) return;
    this.primaryId = winner?.id ?? null;

    for (const agent of this.agents.values()) {
      const shouldBePrimary = agent.id === this.primaryId;
      if (agent.isPrimary === shouldBePrimary) continue;
      agent.isPrimary = shouldBePrimary;
      agent.trainerLook = trainerLookForId(agent.id, shouldBePrimary);
      agent.trainerClass = trainerClassFor(agent.trainerLook);
      this.emit('update', agent);
    }
  }

  /**
   * A subagent started. It is help this session called in, not a trainer of its
   * own, so it shows as the trainer sending out Squirtle.
   *
   * Tracked by identity rather than as a count: SubagentStop fires far more
   * often than SubagentStart in practice, so incrementing and decrementing a
   * number drives it straight to zero and Squirtle never stays out. Unmatched
   * stops are harmless against a set.
   */
  addHelper(seed: AgentSeed, helperId?: string): void {
    const agent = this.ensure(seed);

    const helpers = this.helperIds.get(agent.id) ?? new Map<string, number>();
    helpers.set(helperId ?? `anon-${helpers.size + 1}`, Date.now());
    this.helperIds.set(agent.id, helpers);

    agent.helpers = helpers.size;
    agent.activity = 'spawning';
    agent.lastEventAt = Date.now();
    agent.lastSeenAt = agent.lastEventAt;
    agent.status = 'active';
    this.emit('update', agent);
  }

  /** A subagent finished; Squirtle goes back once the last one is done. */
  removeHelper(id: string, helperId?: string): void {
    const agent = this.agents.get(id);
    const helpers = this.helperIds.get(id);
    if (!agent || !helpers || helpers.size === 0) return;

    if (helperId && helpers.has(helperId)) {
      helpers.delete(helperId);
    } else if (!helperId) {
      // No identity to match on: fall back to retiring the oldest.
      const first = helpers.keys().next().value;
      if (first !== undefined) helpers.delete(first);
    } else {
      return; // a stop for something we never counted - ignore it
    }

    agent.helpers = helpers.size;
    this.emit('update', agent);
  }

  /** Nudge a trainer into `waiting` (permission prompt) without counting a call. */
  setActivity(id: string, activity: Activity): void {
    const agent = this.agents.get(id);
    if (!agent || agent.activity === activity) return;
    agent.activity = activity;
    agent.lastEventAt = Date.now();
    this.emit('update', agent);
  }

  end(id: string): void {
    const agent = this.agents.get(id);
    if (!agent) return;
    agent.status = 'ended';
    agent.sessionOpen = false;
    this.emit('update', agent);
    this.remove(id);
  }

  remove(id: string): void {
    if (!this.agents.delete(id)) return;
    this.helperIds.delete(id);
    this.emit('despawn', id);

    if (this.primaryId === id) {
      this.primaryId = null;
      if (this.agents.size === 0) {
        // All sessions gone — next fresh batch can elect a new champion.
        this.championLeft = false;
      } else {
        // Champion left while others are still running: freeze the title.
        // No existing session inherits champion status.
        this.championLeft = true;
      }
    } else if (this.agents.size === 0) {
      // Last non-champion session gone — clear the freeze for next time.
      this.championLeft = false;
    }
  }

  /** Drop subagents whose stop event never arrived. */
  private expireHelpers(now: number): void {
    for (const [sessionId, helpers] of this.helperIds) {
      let dropped = false;
      for (const [helperId, startedAt] of helpers) {
        if (now - startedAt > HELPER_TTL_MS) {
          helpers.delete(helperId);
          dropped = true;
        }
      }
      if (!dropped) continue;

      const agent = this.agents.get(sessionId);
      if (!agent) {
        this.helperIds.delete(sessionId);
        continue;
      }
      agent.helpers = helpers.size;
      this.emit('update', agent);
    }
  }

  private sweep(): void {
    const now = Date.now();

    for (const agent of this.agents.values()) {
      // A session that told us it started is alive until it tells us it ended.
      // Only guess for the ones we never heard from - and judge that on any
      // sign of life, not just tool calls, so a session you are chatting with
      // is never mistaken for a dead one.
      if (!agent.sessionOpen && now - agent.lastSeenAt > STALE_AFTER_MS) {
        this.remove(agent.id);
        continue;
      }

      const age = now - agent.lastEventAt;
      if (age > IDLE_AFTER_MS && agent.activity !== 'idle' && agent.activity !== 'waiting') {
        agent.activity = 'idle';
        agent.status = 'idle';
        agent.currentTool = undefined;
        agent.currentTarget = undefined;
        this.emit('update', agent);
      }
    }

    this.expireHelpers(now);

    for (const [id, ts] of this.seenEventIds) {
      if (now - ts > 60_000) this.seenEventIds.delete(id);
    }
  }
}

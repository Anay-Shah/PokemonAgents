/**
 * Types for the orchestrator — the system that spawns and coordinates a team
 * of Claude agents, each mapped to a Pokemon role.
 *
 * The orchestrator lives on the server; the client receives updates through
 * the existing AgentStateManager -> WebSocket pipeline, plus a new `dialogue`
 * message type for inter-agent speech bubbles.
 */

/** The roles an agent can play, mapped 1:1 to the Pokemon roster. */
export type AgentRole =
  | 'researcher'   // Pikachu  — reads files, greps, maps the codebase
  | 'editor'       // Charizard — writes and modifies code
  | 'tester'       // Blastoise — runs commands, validates output
  | 'planner'      // Lapras   — breaks tasks into subtasks, coordinates
  | 'web'          // Venusaur — fetches docs, searches for answers
  | 'git';         // Gengar   — commits, branches, PRs

/** Maps each role to the activity it drives in the lab. */
export const ROLE_ACTIVITY: Record<AgentRole, import('./types.js').Activity> = {
  researcher: 'reading',
  editor: 'editing',
  tester: 'bash',
  planner: 'thinking',
  web: 'web',
  git: 'git',
};

/** A request to spawn a coordinated team of agents. */
export interface OrchestrateRequest {
  /** The task to accomplish, in plain English. */
  task: string;
  /** Which roles to activate. Defaults to all six if omitted. */
  roles?: AgentRole[];
  /** Working directory for file operations. Defaults to server cwd. */
  cwd?: string;
}

/** Server's response when an orchestration is kicked off. */
export interface OrchestrateResponse {
  ok: boolean;
  /** Unique id for this orchestration run. */
  runId: string;
  /** The roles that were actually spawned. */
  roles: AgentRole[];
  error?: string;
}

/** An inter-agent message, broadcast over WebSocket for speech bubbles. */
export interface AgentDialogue {
  runId: string;
  from: AgentRole;
  to: AgentRole;
  message: string;
  ts: number;
}

/** WebSocket message for dialogue events. */
export interface DialogueMessage {
  type: 'dialogue';
  dialogue: AgentDialogue;
}

/** A line of live stdout from a running `claude -p` process. */
export interface RunProgressMessage {
  type: 'runProgress';
  runId: string;
  line: string;
  /** True when the run finished (last message for this runId). */
  done?: boolean;
  status?: 'completed' | 'failed' | 'stopped';
}

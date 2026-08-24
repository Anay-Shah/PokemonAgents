/**
 * The contract between the PokeLab server and client.
 *
 * The server turns Claude Code session activity into `AgentState` objects and
 * pushes them over a WebSocket; the client renders each one as a Pokemon in
 * Professor Oak's lab.
 */

/** What an agent is doing right now. Drives which lab station it walks to. */
export type Activity =
  | 'idle'
  | 'reading'
  | 'editing'
  | 'bash'
  | 'web'
  | 'git'
  | 'thinking'
  | 'spawning'
  | 'waiting';

/** Liveness, derived from how recently the session produced an event. */
export type AgentStatus = 'active' | 'idle' | 'ended';

/** A single tool call, kept in a short ring buffer for the activity feed. */
export interface ToolEvent {
  /** Claude Code's `tool_use_id`, used to dedupe hook events against JSONL events. */
  id: string;
  agentId: string;
  tool: string;
  /** Human-readable object of the action: a file path, a command, a URL. */
  target?: string;
  activity: Activity;
  ts: number;
  /**
   * True when the tool call came back as an error. Drives the confusion sprite
   * over the Pokemon whose station the failing work belongs to.
   */
  isError?: boolean;
}

export interface AgentStats {
  toolCalls: number;
  filesEdited: number;
  /** Best-effort token total scraped from transcript usage blocks. */
  tokens: number;
  startedAt: number;
}

/**
 * One Claude Code session, drawn in the lab as a trainer. The Pokemon it has
 * out is derived on the client from `activity` - see `speciesForActivity`.
 */
export interface AgentState {
  /** Claude Code session id. One per terminal - subagents are not sessions. */
  id: string;
  /** Claude Code's own name for the session, e.g. 'anayshah-67'. */
  sessionName?: string;
  /**
   * How many subagents this session currently has running.
   *
   * Subagents are not trainers in their own right - they are help the session
   * called in - so their work is attributed here and shown as the trainer's
   * Squirtle being out.
   */
  helpers: number;

  /** Which `~/.claude*` directory this session belongs to. */
  configDir: string;
  cwd: string;
  projectName: string;
  model?: string;

  /** Which trainer sprite to draw, derived deterministically from `id`. */
  trainerLook: number;
  /** Display name for that sprite, e.g. 'SCIENTIST'. */
  trainerClass: string;
  /** The first session the server saw; fields Ash's team. */
  isPrimary: boolean;

  activity: Activity;
  currentTool?: string;
  currentTarget?: string;

  stats: AgentStats;
  recent: ToolEvent[];

  /** When this session last ran a tool. Drives the idle/working distinction. */
  lastEventAt: number;
  /**
   * When we last saw *any* sign of life, including plain chat messages. Drives
   * staleness: a session you are talking to is alive even if it runs no tools.
   */
  lastSeenAt: number;
  status: AgentStatus;
  /**
   * When a tool call last failed, and which station it belonged to. The Pokemon
   * posted there shows a confusion sprite for a few seconds afterwards.
   */
  lastErrorAt?: number;
  lastErrorActivity?: Activity;
  /**
   * True once a SessionStart hook has been seen and until SessionEnd. While
   * set, the session is known to be alive and is never aged out for going
   * quiet - only sessions we cannot observe this way fall back to staleness.
   */
  sessionOpen: boolean;
}

/* ------------------------------------------------------------------ */
/* WebSocket protocol                                                  */
/* ------------------------------------------------------------------ */

export interface SnapshotMessage {
  type: 'snapshot';
  agents: AgentState[];
  serverTime: number;
}

export interface UpdateMessage {
  type: 'update';
  agent: AgentState;
}

export interface DespawnMessage {
  type: 'despawn';
  id: string;
}

export interface EventMessage {
  type: 'event';
  event: ToolEvent;
}

/** Emitted when a trainer earns a badge. */
export interface BadgeMessage {
  type: 'badge';
  id: string;
  badges: number;
}

export type ServerMessage =
  | SnapshotMessage
  | UpdateMessage
  | DespawnMessage
  | EventMessage
  | BadgeMessage
  | import('./orchestrator.js').DialogueMessage
  | import('./orchestrator.js').RunProgressMessage;

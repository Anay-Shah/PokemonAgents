import type { Activity } from './types.js';

/**
 * Tool name -> activity. This is the core mechanic: the activity decides which
 * station in Oak's lab the Pokemon walks to.
 */
const TOOL_ACTIVITY: Record<string, Activity> = {
  Read: 'reading',
  Grep: 'reading',
  Glob: 'reading',
  NotebookRead: 'reading',

  Edit: 'editing',
  Write: 'editing',
  NotebookEdit: 'editing',
  MultiEdit: 'editing',

  Bash: 'bash',
  PowerShell: 'bash',
  BashOutput: 'bash',
  KillShell: 'bash',

  WebFetch: 'web',
  WebSearch: 'web',

  Agent: 'spawning',
  Task: 'spawning',

  TaskCreate: 'thinking',
  TaskUpdate: 'thinking',
  TaskList: 'thinking',
  ExitPlanMode: 'thinking',
  Skill: 'thinking',
  ToolSearch: 'thinking',
  AskUserQuestion: 'waiting',
};

/** Bash commands that should send the Pokemon to the PC storage box instead. */
const GIT_COMMAND = /^\s*(git|gh)\b/;

export function activityForTool(tool: string, input?: unknown): Activity {
  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = (input as { command?: string } | undefined)?.command;
    if (typeof cmd === 'string' && GIT_COMMAND.test(cmd)) return 'git';
  }
  if (tool.startsWith('mcp__')) return 'web';
  return TOOL_ACTIVITY[tool] ?? 'thinking';
}

/**
 * Pull a short human-readable subject out of a tool input, for the activity
 * feed and the dialogue box. Defensive: tool input shapes change over time.
 */
export function targetForTool(_tool: string, input?: unknown): string | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const i = input as Record<string, unknown>;

  const str = (v: unknown): string | undefined =>
    typeof v === 'string' && v.length > 0 ? v : undefined;

  const path = str(i.file_path) ?? str(i.notebook_path) ?? str(i.path);
  if (path) return basename(path);

  const cmd = str(i.command);
  if (cmd) return truncate(cmd, 48);

  const pattern = str(i.pattern);
  if (pattern) return truncate(pattern, 32);

  const url = str(i.url);
  if (url) return truncate(url.replace(/^https?:\/\//, ''), 40);

  const query = str(i.query);
  if (query) return truncate(query, 40);

  const subagent = str(i.subagent_type) ?? str(i.description);
  if (subagent) return truncate(subagent, 32);

  const skill = str(i.skill);
  if (skill) return skill;

  return undefined;
}

function basename(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

function truncate(s: string, n: number): string {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > n ? flat.slice(0, n - 1) + '…' : flat;
}

/**
 * The tools each Pokemon knows, phrased as moves.
 *
 * Real tool names double as move names nicely - READ, GREP, BASH already look
 * the part in caps - so a sleeping Pokemon can tell you what it is for without
 * inventing a second vocabulary you would then have to translate.
 */
export const ACTIVITY_MOVES: Record<Activity, string[]> = {
  reading: ['READ', 'GREP', 'GLOB'],
  editing: ['EDIT', 'WRITE', 'NOTEBOOK-EDIT'],
  bash: ['BASH', 'POWERSHELL', 'TEST-RUN'],
  web: ['WEB-SEARCH', 'WEB-FETCH', 'MCP-LINK'],
  git: ['GIT', 'COMMIT', 'STATUS-CHECK'],
  thinking: ['PLAN', 'TASK-LIST', 'SKILL'],
  spawning: ['CALL-AGENT', 'SQUAD-UP'],
  idle: ['REST'],
  waiting: ['STAND-BY'],
};

/** Battle-log verb used by the activity feed: "BULBASAUR used READ!" */
export const ACTIVITY_LABEL: Record<Activity, string> = {
  idle: 'is resting',
  reading: 'is researching',
  editing: 'is tinkering',
  bash: 'is running tests',
  web: 'is browsing the network',
  git: 'is filing records',
  thinking: 'is thinking',
  spawning: 'is calling for help',
  waiting: 'needs your attention',
};

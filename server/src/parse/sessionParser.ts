import { activityForTool, targetForTool } from '@pokelab/shared';
import type { IncomingEvent } from '../state/agentStateManager.js';

/**
 * Claude Code's transcript format is internal and changes between releases, so
 * every field access here is optional-chained. A shape we don't recognise
 * yields `null` (the agent stays present but idle) rather than throwing.
 */

export interface ParsedLine {
  sessionId?: string;
  cwd?: string;
  model?: string;
  /** Subagent entries are marked as sidechains in the transcript. */
  isSidechain?: boolean;
  agentType?: string;
  ts?: number;
  tokens?: number;
  /** One entry per tool_use block found on an assistant message. */
  toolUses: Array<{ id?: string; name: string; input?: unknown }>;
}

export function parseLine(raw: string): ParsedLine | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed[0] !== '{') return null;

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    // Half-written final line; the watcher will re-read it once complete.
    return null;
  }

  const message = obj.message as Record<string, unknown> | undefined;
  const content = message?.content;

  const toolUses: ParsedLine['toolUses'] = [];
  if (Array.isArray(content)) {
    for (const block of content) {
      if (
        block &&
        typeof block === 'object' &&
        (block as { type?: unknown }).type === 'tool_use'
      ) {
        const b = block as { id?: unknown; name?: unknown; input?: unknown };
        if (typeof b.name === 'string') {
          toolUses.push({
            id: typeof b.id === 'string' ? b.id : undefined,
            name: b.name,
            input: b.input,
          });
        }
      }
    }
  }

  const usage = message?.usage as Record<string, unknown> | undefined;
  const tokens =
    num(usage?.input_tokens) +
    num(usage?.output_tokens) +
    num(usage?.cache_read_input_tokens) +
    num(usage?.cache_creation_input_tokens);

  const timestamp = obj.timestamp;
  const ts =
    typeof timestamp === 'string' ? Date.parse(timestamp) || undefined : undefined;

  return {
    sessionId: str(obj.sessionId) ?? str(obj.session_id),
    cwd: str(obj.cwd),
    model: str(message?.model),
    isSidechain: obj.isSidechain === true,
    agentType: str(obj.agentType) ?? str(obj.subagentType),
    ts,
    tokens: tokens || undefined,
    toolUses,
  };
}

/** Turn a parsed transcript line into the events the state manager consumes. */
export function eventsFromLine(
  parsed: ParsedLine,
  fallback: { sessionId: string; cwd: string; configDir: string },
): IncomingEvent[] {
  const sessionId = parsed.sessionId ?? fallback.sessionId;
  const cwd = parsed.cwd ?? fallback.cwd;

  // Sidechain (subagent) work is credited to the session that called it in.
  // A subagent is help a trainer summoned, not a trainer of its own, so it
  // never gets a sprite - the parent's Squirtle stands for it.
  return parsed.toolUses.map((tu) => ({
    id: sessionId,
    configDir: fallback.configDir,
    cwd,
    model: parsed.model,
    eventId: tu.id,
    tool: tu.name,
    target: targetForTool(tu.name, tu.input),
    activity: activityForTool(tu.name, tu.input),
    ts: parsed.ts,
    tokens: parsed.tokens,
  }));
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

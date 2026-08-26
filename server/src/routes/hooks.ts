import path from 'node:path';
import { Hono } from 'hono';
import { activityForTool, targetForTool } from '@agentshell/shared';
import type { AgentStateManager } from '../state/agentStateManager.js';

/**
 * Receives Claude Code hook payloads. This is the low-latency path: the JSONL
 * watcher already sees everything, but hooks arrive the instant a tool call
 * finishes rather than on the next file flush, and they carry subagent identity
 * (`agent_id` / `agent_type`) that the transcript does not expose cleanly.
 *
 * Events are deduped against the watcher by `tool_use_id`.
 */
export function hooksRoute(agents: AgentStateManager): Hono {
  const app = new Hono();

  app.post('/claude', async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ ok: false }, 400);
    }

    const event = str(body.hook_event_name) ?? 'unknown';
    // Logged because whether hooks reach us at all is the first thing you want
    // to know when a session does not show up in the lab.
    console.log(
      `[hook] ${event}` +
        (body.tool_name ? ` ${String(body.tool_name)}` : '') +
        (body.agent_id ? ` agent=${String(body.agent_id)}` : ''),
    );

    const sessionId = str(body.session_id);
    if (!sessionId) return c.json({ ok: true });

    const cwd = str(body.cwd) ?? process.cwd();
    const configDir = configDirFromTranscript(str(body.transcript_path));

    // Everything is credited to the session, including subagent work: a
    // subagent is help this trainer called in, represented by its Squirtle.
    const id = sessionId;
    const seed = { id, configDir, cwd };

    switch (event) {
      case 'SessionStart':
        // Authoritative liveness: from here the trainer stays in the lab until
        // we are told the session ended, however quiet it goes.
        agents.open({ ...seed, model: str(body.model) });
        break;

      case 'SessionEnd':
        agents.end(id);
        break;

      case 'SubagentStart':
        agents.addHelper(seed, str(body.agent_id));
        break;

      case 'SubagentStop':
        agents.removeHelper(id, str(body.agent_id));
        break;

      case 'Notification': {
        // A permission prompt is waiting on the user - show the FRLG "!" bubble.
        agents.setActivity(id, 'waiting');
        break;
      }

      case 'Stop':
        agents.setActivity(id, 'idle');
        break;

      case 'PostToolUse':
      case 'PostToolUseFailure': {
        const tool = str(body.tool_name);
        if (!tool) break;
        const input = body.tool_input;
        agents.applyEvent({
          ...seed,
          eventId: str(body.tool_use_id),
          tool,
          target: targetForTool(tool, input),
          activity: activityForTool(tool, input),
          ts: Date.now(),
          isError: isFailure(event, body.tool_response),
        });
        break;
      }

      default:
        break;
    }

    return c.json({ ok: true });
  });

  return app;
}

/**
 * Whether a PostToolUse payload describes a failure.
 *
 * The dedicated failure event is the clear signal; `tool_response.is_error` is
 * checked as well because plain PostToolUse carries it for tools that report an
 * error without throwing.
 */
function isFailure(event: string, response: unknown): boolean {
  if (event === 'PostToolUseFailure') return true;
  if (!response || typeof response !== 'object') return false;
  return (response as { is_error?: unknown }).is_error === true;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** `.../.claude-work/projects/<proj>/<id>.jsonl` -> `.claude-work` */
function configDirFromTranscript(transcriptPath?: string): string {
  if (!transcriptPath) return '.claude';
  const parts = transcriptPath.split(/[\\/]/);
  const idx = parts.lastIndexOf('projects');
  return idx > 0 ? parts[idx - 1] : path.basename(path.dirname(transcriptPath));
}

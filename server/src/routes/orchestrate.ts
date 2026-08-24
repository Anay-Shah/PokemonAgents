import { Hono } from 'hono';
import type { AgentOrchestrator } from '../orchestrator/agentOrchestrator.js';

export function orchestrateRoute(orchestrator: AgentOrchestrator): Hono {
  const app = new Hono();

  /**
   * POST /api/orchestrate
   *
   * Default: single agent (one `claude -p` process). Safe, predictable.
   * Set `mode: "team"` + `agentCount` to opt into multi-agent (capped at 3).
   */
  app.post('/', async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ ok: false, error: 'Invalid JSON' }, 400);
    }

    const task = typeof body.task === 'string' ? body.task.trim() : '';
    if (!task) {
      return c.json({ ok: false, error: 'Missing "task" field' }, 400);
    }

    const mode = body.mode === 'team' ? 'team' : 'single';
    const cwd = typeof body.cwd === 'string' ? body.cwd : undefined;

    let run;
    if (mode === 'team') {
      const agentCount = typeof body.agentCount === 'number' ? body.agentCount : 2;
      run = orchestrator.startTeam(task, agentCount, cwd);
    } else {
      run = orchestrator.startSingle(task, cwd);
    }

    return c.json({
      ok: true,
      runId: run.id,
      mode: run.mode,
      agentCount: run.agentCount,
    });
  });

  /** Stop a specific run. */
  app.post('/:runId/stop', (c) => {
    const stopped = orchestrator.stop(c.req.param('runId'));
    return c.json({ ok: stopped });
  });

  /** Emergency: stop ALL running orchestrations. */
  app.post('/stop-all', (c) => {
    const count = orchestrator.stopAll();
    return c.json({ ok: true, stopped: count });
  });

  /** Get run status. */
  app.get('/:runId', (c) => {
    const run = orchestrator.getRun(c.req.param('runId'));
    if (!run) return c.json({ ok: false, error: 'Run not found' }, 404);
    return c.json({ ok: true, run });
  });

  return app;
}

import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import type { AgentDialogue, RunProgressMessage } from '@agentshell/shared';

/**
 * Orchestrates Claude Code agents for task execution.
 *
 * **Safety-first design:**
 * - Default mode is SINGLE AGENT — one `claude -p` process, one session,
 *   one trainer in the lab. This is what Oak's dialogue uses.
 * - Team mode (multiple specialists) is opt-in and capped at MAX_AGENTS.
 * - Every run can be stopped from the UI or API.
 * - The run status is broadcast so the UI can show progress.
 *
 * Each process is a real Claude Code session running under the user's existing
 * subscription. The hooks in ~/.claude/settings.json fire automatically.
 */

/** Hard cap on concurrent agents per run. Even in team mode, never exceed this. */
const MAX_AGENTS = 3;

type OrchestratorEvents = {
  dialogue: [AgentDialogue];
  runUpdate: [OrchestratorRun];
  progress: [RunProgressMessage];
};

export type RunMode = 'single' | 'team';

export interface OrchestratorRun {
  id: string;
  task: string;
  mode: RunMode;
  status: 'running' | 'completed' | 'failed' | 'stopped';
  startedAt: number;
  /** How many claude processes this run will spawn (known before execution). */
  agentCount: number;
  /** PIDs of spawned claude processes, for tracking/stopping. */
  pids: number[];
}

export class AgentOrchestrator extends EventEmitter<OrchestratorEvents> {
  private runs = new Map<string, OrchestratorRun>();
  private processes = new Map<string, ChildProcess>();

  /**
   * Start a single-agent run. One `claude -p` process, one session.
   * This is the safe default used by Oak's dialogue.
   */
  startSingle(task: string, cwd?: string): OrchestratorRun {
    const runId = crypto.randomUUID();
    const run: OrchestratorRun = {
      id: runId,
      task,
      mode: 'single',
      status: 'running',
      startedAt: Date.now(),
      agentCount: 1,
      pids: [],
    };
    this.runs.set(runId, run);

    void this.executeSingle(run, cwd ?? process.cwd());
    return run;
  }

  /**
   * Start a team run. Spawns a planner + up to MAX_AGENTS specialists.
   * Opt-in only — never the default.
   */
  startTeam(task: string, agentCount: number, cwd?: string): OrchestratorRun {
    const capped = Math.min(agentCount, MAX_AGENTS);
    const runId = crypto.randomUUID();
    const run: OrchestratorRun = {
      id: runId,
      task,
      mode: 'team',
      status: 'running',
      startedAt: Date.now(),
      agentCount: capped + 1, // +1 for planner
      pids: [],
    };
    this.runs.set(runId, run);

    void this.executeTeam(run, capped, cwd ?? process.cwd());
    return run;
  }

  getRun(id: string): OrchestratorRun | undefined {
    return this.runs.get(id);
  }

  /** Stop all processes in a run immediately. */
  stop(runId: string): boolean {
    const run = this.runs.get(runId);
    if (!run || run.status !== 'running') return false;

    for (const [key, proc] of this.processes) {
      if (key.startsWith(runId)) {
        try { proc.kill('SIGTERM'); } catch { /* already dead */ }
        this.processes.delete(key);
      }
    }
    for (const pid of run.pids) {
      try { process.kill(pid, 'SIGTERM'); } catch { /* already dead */ }
    }

    run.status = 'stopped';
    this.emit('runUpdate', run);
    console.log(`[orchestrator] Run ${runId.slice(0, 8)} stopped by user`);
    return true;
  }

  /** Stop ALL running orchestration runs. Emergency kill. */
  stopAll(): number {
    let count = 0;
    for (const run of this.runs.values()) {
      if (run.status === 'running') {
        this.stop(run.id);
        count++;
      }
    }
    return count;
  }

  /** Single agent: just run one `claude -p` with the task directly. */
  private async executeSingle(run: OrchestratorRun, cwd: string): Promise<void> {
    try {
      console.log(`[orchestrator] Single agent: "${run.task.slice(0, 80)}"`);

      const output = await this.runClaude(run, 'editor', run.task, cwd);

      if ((run as OrchestratorRun).status === 'stopped') return;
      run.status = 'completed';
      console.log(`[orchestrator] Single agent finished (${output.length} chars)`);
      this.emit('runUpdate', run);
    } catch (err) {
      if ((run as OrchestratorRun).status === 'stopped') return;
      console.error(`[orchestrator] Single agent failed:`, err);
      run.status = 'failed';
      this.emit('runUpdate', run);
    }
  }

  /** Team mode: planner decomposes, then up to `count` specialists run. */
  private async executeTeam(
    run: OrchestratorRun,
    count: number,
    cwd: string,
  ): Promise<void> {
    try {
      console.log(`[orchestrator] Team run: "${run.task.slice(0, 80)}" (max ${count} agents)`);

      const planPrompt =
        `Break the following task into at most ${count} specific subtasks. ` +
        `Output ONLY a JSON array like: [{"task": "description"}, ...]. Be specific.\n\n` +
        `Task: ${run.task}`;

      const planOutput = await this.runClaude(run, 'planner', planPrompt, cwd);
      if ((run as OrchestratorRun).status === 'stopped') return;

      const jsonMatch = planOutput.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        run.status = 'failed';
        this.emit('runUpdate', run);
        return;
      }

      let subtasks: string[];
      try {
        const parsed = JSON.parse(jsonMatch[0]) as unknown[];
        subtasks = parsed
          .filter((item): item is { task: string } =>
            !!item && typeof item === 'object' &&
            typeof (item as Record<string, unknown>).task === 'string')
          .map((item) => item.task)
          .slice(0, count);
      } catch {
        run.status = 'failed';
        this.emit('runUpdate', run);
        return;
      }

      console.log(`[orchestrator] Plan: ${subtasks.length} subtasks`);
      for (const s of subtasks) console.log(`  → ${s.slice(0, 80)}`);

      // Run subtasks in parallel (capped at `count`)
      const results = await Promise.allSettled(
        subtasks.map((task, i) =>
          this.runClaude(run, `agent-${i}`, task, cwd),
        ),
      );

      if ((run as OrchestratorRun).status === 'stopped') return;

      const failures = results.filter((r) => r.status === 'rejected');
      run.status = failures.length === results.length ? 'failed' : 'completed';
      console.log(`[orchestrator] Team run ${run.id.slice(0, 8)} — ${run.status}`);
      this.emit('runUpdate', run);
    } catch (err) {
      if ((run as OrchestratorRun).status === 'stopped') return;
      console.error(`[orchestrator] Team run failed:`, err);
      run.status = 'failed';
      this.emit('runUpdate', run);
    }
  }

  /**
   * Run `claude -p "prompt"`, streaming stdout line-by-line over WebSocket
   * so the user can watch the agent work in real time.
   * Hooks fire automatically for every tool call.
   */
  private runClaude(
    run: OrchestratorRun,
    label: string,
    prompt: string,
    cwd: string,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      if ((run as OrchestratorRun).status === 'stopped') {
        reject(new Error('Run was stopped'));
        return;
      }

      const proc = spawn('claude', ['-p', prompt, '--verbose'], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env },
      });

      const key = `${run.id}-${label}`;
      this.processes.set(key, proc);
      if (proc.pid) run.pids.push(proc.pid);

      const outputChunks: Buffer[] = [];
      const errChunks: Buffer[] = [];
      let remainder = '';

      // Stream stdout line by line to the client in real time.
      proc.stdout?.on('data', (chunk: Buffer) => {
        outputChunks.push(chunk);
        const text = remainder + chunk.toString('utf8');
        const lines = text.split('\n');
        remainder = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          this.emit('progress', { type: 'runProgress', runId: run.id, line: trimmed });
        }
      });

      proc.stderr?.on('data', (chunk: Buffer) => errChunks.push(chunk));

      proc.on('close', (code) => {
        this.processes.delete(key);

        // Flush any remaining partial line.
        if (remainder.trim()) {
          this.emit('progress', { type: 'runProgress', runId: run.id, line: remainder.trim() });
        }

        const output = Buffer.concat(outputChunks).toString('utf8');
        const stderr = Buffer.concat(errChunks).toString('utf8');
        const stopped = (run as OrchestratorRun).status === 'stopped';

        if (stopped) {
          this.emit('progress', { type: 'runProgress', runId: run.id, line: '— stopped —', done: true, status: 'stopped' });
          resolve(output);
        } else if (code !== 0 && output.length === 0) {
          const msg = stderr.slice(0, 200);
          this.emit('progress', { type: 'runProgress', runId: run.id, line: `Error: ${msg}`, done: true, status: 'failed' });
          console.error(`[orchestrator] claude -p (${label}) exited ${code}: ${msg}`);
          reject(new Error(`claude -p exited with code ${code}`));
        } else {
          this.emit('progress', { type: 'runProgress', runId: run.id, line: '— done —', done: true, status: 'completed' });
          resolve(output);
        }
      });

      proc.on('error', (err) => {
        this.processes.delete(key);
        reject(err);
      });
    });
  }

}

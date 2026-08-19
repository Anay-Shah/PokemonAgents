import { execFile } from 'node:child_process';
import type { AgentStateManager } from '../state/agentStateManager.js';

/**
 * Polls `claude agents --json` for the authoritative list of running sessions.
 *
 * Everything else in this server infers liveness: a transcript stopped growing,
 * so *maybe* the session exited. That guess is wrong in both directions - a
 * session you left open looks dead, and a closed terminal lingers until a timer
 * expires. This asks Claude Code directly, and it answers with a PID.
 *
 * It is strictly an improvement on top: if the CLI is missing or the command
 * fails, nothing is pruned and the timer-based fallback still applies.
 */

const POLL_INTERVAL_MS = 8_000;
const COMMAND_TIMEOUT_MS = 10_000;

export interface LiveSession {
  pid: number;
  cwd: string;
  sessionId: string;
  name?: string;
  status?: string;
  startedAt?: number;
  kind?: string;
}

export class SessionRegistry {
  private timer?: NodeJS.Timeout;
  private running = false;
  /** Stays false until one poll succeeds, so a broken CLI never prunes. */
  private healthy = false;
  private warned = false;

  constructor(private readonly agents: AgentStateManager) {}

  start(): void {
    void this.poll();
    this.timer = setInterval(() => void this.poll(), POLL_INTERVAL_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  get isHealthy(): boolean {
    return this.healthy;
  }

  private async poll(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const sessions = await listSessions();
      this.healthy = true;
      this.agents.reconcileLive(sessions);
    } catch (err) {
      if (!this.warned) {
        this.warned = true;
        console.log(
          `  Session registry → unavailable (${(err as Error).message.split('\n')[0]});` +
            ' falling back to transcript staleness',
        );
      }
    } finally {
      this.running = false;
    }
  }
}

function listSessions(): Promise<LiveSession[]> {
  return new Promise((resolve, reject) => {
    execFile(
      'claude',
      ['agents', '--json'],
      // `claude` is a .cmd shim on Windows, so it needs a shell to resolve.
      { timeout: COMMAND_TIMEOUT_MS, shell: true, windowsHide: true },
      (error, stdout) => {
        if (error) return reject(error);
        try {
          const parsed: unknown = JSON.parse(stdout);
          if (!Array.isArray(parsed)) return resolve([]);
          resolve(
            parsed.filter(
              (s): s is LiveSession =>
                !!s &&
                typeof s === 'object' &&
                typeof (s as LiveSession).sessionId === 'string',
            ),
          );
        } catch (parseError) {
          reject(parseError as Error);
        }
      },
    );
  });
}

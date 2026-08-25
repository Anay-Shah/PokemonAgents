import { execFile } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AgentStateManager } from '../state/agentStateManager.js';

/**
 * Polls for the authoritative list of running Claude Code sessions by inspecting
 * live `claude` processes via `lsof`.
 *
 * Strategy:
 *   1. Ask `lsof` for the working directory of every process named `claude`.
 *   2. For each unique CWD, find the matching transcript directory under
 *      ~/.claude[*]/projects/ (Claude encodes the CWD by replacing path
 *      separators with hyphens).
 *   3. Among the .jsonl files in that directory, the N most recently modified
 *      are the live sessions (N = number of claude processes in that CWD).
 *   4. Return their UUIDs as session IDs for reconciliation.
 *
 * Falls back gracefully if lsof is unavailable (non-macOS/Linux) or returns
 * nothing — the transcript-staleness timer kicks in as before.
 */

const POLL_INTERVAL_MS = 8_000;
const LSOF_TIMEOUT_MS = 5_000;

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
  /** Stays false until one poll succeeds, so a broken setup never prunes. */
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

/**
 * Returns a map of CWD → number of `claude` processes running there.
 * Uses `lsof -a -d cwd -c claude -Fn` which outputs lines like:
 *   p<pid>
 *   fcwd
 *   n<path>
 */
function getClaudeCwds(): Promise<Map<string, number>> {
  return new Promise((resolve, reject) => {
    execFile(
      'lsof',
      ['-a', '-d', 'cwd', '-c', 'claude', '-Fn'],
      { timeout: LSOF_TIMEOUT_MS },
      (err, stdout) => {
        if (err) {
          // lsof itself is unavailable or errored — caller falls back to staleness.
          reject(err);
          return;
        }
        // lsof ran but found no claude processes — valid empty result.
        const counts = new Map<string, number>();
        if (stdout) {
          for (const line of stdout.split('\n')) {
            if (line.startsWith('n')) {
              const cwd = line.slice(1);
              counts.set(cwd, (counts.get(cwd) ?? 0) + 1);
            }
          }
        }
        resolve(counts);
      },
    );
  });
}

/**
 * Encodes a filesystem path to the format Claude uses for transcript
 * directory names: all path separators (/ and \) become hyphens.
 * e.g. /Users/ana/myproject  →  -Users-ana-myproject
 */
function encodeCwd(cwd: string): string {
  return cwd.replace(/[/\\]/g, '-');
}

async function listSessions(): Promise<LiveSession[]> {
  const cwdCounts = await getClaudeCwds();
  // lsof ran and found no claude processes — authoritatively empty.
  if (cwdCounts.size === 0) return [];

  const home = os.homedir();
  let homeEntries: string[];
  try {
    homeEntries = await fsp.readdir(home);
  } catch {
    return [];
  }

  // Collect all ~/.claude*/projects/ roots
  const projectsRoots: string[] = [];
  for (const entry of homeEntries) {
    if (!entry.startsWith('.claude')) continue;
    const projectsDir = path.join(home, entry, 'projects');
    try {
      const stat = await fsp.stat(projectsDir);
      if (stat.isDirectory()) projectsRoots.push(projectsDir);
    } catch {
      /* no projects subdir */
    }
  }

  const sessions: LiveSession[] = [];

  for (const [cwd, count] of cwdCounts) {
    const encoded = encodeCwd(cwd);

    for (const projectsRoot of projectsRoots) {
      const transcriptDir = path.join(projectsRoot, encoded);

      let files: string[];
      try {
        files = await fsp.readdir(transcriptDir);
      } catch {
        continue;
      }

      const jsonlFiles = files.filter((f) => f.endsWith('.jsonl'));
      if (jsonlFiles.length === 0) continue;

      // Stat all candidates so we can sort by most-recently-modified.
      const withMtimes = (
        await Promise.all(
          jsonlFiles.map(async (f) => {
            try {
              const stat = await fsp.stat(path.join(transcriptDir, f));
              return { f, mtime: stat.mtimeMs };
            } catch {
              return null;
            }
          }),
        )
      ).filter((x): x is { f: string; mtime: number } => x !== null);

      withMtimes.sort((a, b) => b.mtime - a.mtime);

      // The `count` newest transcripts belong to the live processes.
      for (const { f } of withMtimes.slice(0, count)) {
        const sessionId = path.basename(f, '.jsonl');
        sessions.push({ pid: 0, cwd, sessionId });
      }
    }
  }

  return sessions;
}

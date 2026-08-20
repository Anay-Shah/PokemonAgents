import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import { eventsFromLine, parseLine } from '../parse/sessionParser.js';
import type { AgentStateManager } from '../state/agentStateManager.js';

/** On startup, only replay transcripts touched this recently. */
const BACKFILL_WINDOW_MS = 5 * 60_000;
/** How much of the tail to read when backfilling an already-running session. */
const BACKFILL_BYTES = 256 * 1024;
/**
 * Transcripts touched within this window are assumed to belong to sessions that
 * may still be open, so the trainer is registered even though the history is
 * not replayed. Matches the staleness window in AgentStateManager.
 */
const REGISTER_WINDOW_MS = 20 * 60_000;
/** Enough tail to find a line naming the session. */
const IDENTITY_BYTES = 16 * 1024;

/**
 * Tails every `.jsonl` transcript under `~/.claude<any>/projects/`.
 *
 * This is the zero-setup baseline: it works for every session whether or not
 * the PokeLab hook is installed, including sessions that were already running
 * before the dashboard started. The hook endpoint layers lower latency on top.
 */
export class ClaudeWatcher {
  private watcher?: FSWatcher;
  /** Byte offset already consumed, per transcript file. */
  private offsets = new Map<string, number>();
  /** Guards against overlapping reads of the same file. */
  private reading = new Set<string>();

  constructor(private readonly agents: AgentStateManager) {}

  async start(): Promise<string[]> {
    const configDirs = await discoverConfigDirs();
    if (configDirs.length === 0) return [];

    const roots = configDirs.map((d) => path.join(d, 'projects'));

    this.watcher = chokidar.watch(roots, {
      ignored: (p) => p.endsWith('.jsonl') === false && path.extname(p) !== '',
      depth: 3,
      ignoreInitial: false,
      awaitWriteFinish: false,
      usePolling: false,
    });

    this.watcher.on('add', (file) => void this.onAdd(file));
    this.watcher.on('change', (file) => void this.onChange(file));
    this.watcher.on('error', (err) => console.error('[watcher]', err));

    return configDirs;
  }

  async stop(): Promise<void> {
    await this.watcher?.close();
  }

  private async onAdd(file: string): Promise<void> {
    if (!file.endsWith('.jsonl')) return;
    try {
      const stat = await fsp.stat(file);
      const age = Date.now() - stat.mtimeMs;

      if (age <= BACKFILL_WINDOW_MS) {
        // Recently active: replay the tail so its work shows up straight away.
        this.offsets.set(file, Math.max(0, stat.size - BACKFILL_BYTES));
        await this.consume(file);
        return;
      }

      // Older than that, don't replay - it would flood the feed and inflate the
      // move counter with work that already happened. But the session may well
      // still be open, so register the trainer without any of its history.
      this.offsets.set(file, stat.size);
      if (age <= REGISTER_WINDOW_MS) await this.registerOnly(file, stat.size);
    } catch {
      /* file vanished between event and stat */
    }
  }

  /** Pull just the session identity out of a transcript, replaying nothing. */
  private async registerOnly(file: string, size: number): Promise<void> {
    try {
      const chunk = await readRange(file, Math.max(0, size - IDENTITY_BYTES), size);
      const context = contextForFile(file);

      // Walk backwards for the newest line that names the session.
      const lines = chunk.split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        const parsed = parseLine(lines[i]);
        if (!parsed?.sessionId || parsed.isSidechain) continue;
        this.agents.touch({
          id: parsed.sessionId,
          configDir: context.configDir,
          cwd: parsed.cwd ?? context.cwd,
          model: parsed.model,
        });
        return;
      }
    } catch {
      /* unreadable transcript - nothing to register */
    }
  }

  private async onChange(file: string): Promise<void> {
    if (!file.endsWith('.jsonl')) return;
    await this.consume(file);
  }

  private async consume(file: string): Promise<void> {
    if (this.reading.has(file)) return;
    this.reading.add(file);
    try {
      const stat = await fsp.stat(file);
      let from = this.offsets.get(file) ?? 0;
      // Truncated or rotated (e.g. /clear): start over.
      if (stat.size < from) from = 0;
      if (stat.size === from) return;

      const chunk = await readRange(file, from, stat.size);
      // Only consume through the last complete line; keep the remainder for
      // the next change event so a half-flushed line is never dropped.
      const lastNewline = chunk.lastIndexOf('\n');
      if (lastNewline === -1) return;

      this.offsets.set(file, from + Buffer.byteLength(chunk.slice(0, lastNewline + 1)));

      const context = contextForFile(file);
      for (const line of chunk.slice(0, lastNewline).split('\n')) {
        const parsed = parseLine(line);
        if (!parsed) continue;

        // Register the session on *any* transcript line, not just tool calls.
        // A terminal you have only said hello in is still a live session and
        // should have a trainer standing in the lab.
        if (!parsed.isSidechain && parsed.sessionId) {
          this.agents.touch({
            id: parsed.sessionId,
            configDir: context.configDir,
            cwd: parsed.cwd ?? context.cwd,
            model: parsed.model,
          });
        }

        // Errors are reported on their own line, after the call they belong to.
        if (parsed.sessionId) {
          for (const toolUseId of parsed.toolErrors) {
            this.agents.markToolError(parsed.sessionId, toolUseId);
          }
        }

        if (parsed.toolUses.length === 0) continue;
        for (const event of eventsFromLine(parsed, context)) {
          this.agents.applyEvent(event);
        }
      }
    } catch (err) {
      console.error('[watcher] failed to read', file, err);
    } finally {
      this.reading.delete(file);
    }
  }
}

function readRange(file: string, start: number, end: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    fs.createReadStream(file, { start, end: end - 1 })
      .on('data', (c) => chunks.push(c as Buffer))
      .on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      .on('error', reject);
  });
}

/**
 * `~/.claude/projects/<encoded-cwd>/<session-id>.jsonl`
 * The encoded directory name is a lossy transform of the cwd, so it is only a
 * fallback: transcript lines carry the real `cwd`.
 */
function contextForFile(file: string): {
  sessionId: string;
  cwd: string;
  configDir: string;
} {
  const sessionId = path.basename(file, '.jsonl');
  const projectDir = path.basename(path.dirname(file));
  const configDir = path.basename(path.resolve(path.dirname(file), '..', '..'));

  // `C:\Users\Ana\proj` is encoded as `C--Users-Ana-proj`. The transform is
  // lossy so we cannot rebuild the path, but the last segment is the folder
  // name, which is all the UI actually shows.
  const leaf = projectDir.split('-').filter(Boolean).pop() ?? projectDir;

  return { sessionId, cwd: leaf, configDir };
}

/** Every `~/.claude*` directory that contains a `projects/` subdirectory. */
export async function discoverConfigDirs(): Promise<string[]> {
  const home = os.homedir();
  let entries: string[];
  try {
    entries = await fsp.readdir(home);
  } catch {
    return [];
  }

  const found: string[] = [];
  for (const entry of entries) {
    if (!entry.startsWith('.claude')) continue;
    const dir = path.join(home, entry);
    try {
      const stat = await fsp.stat(path.join(dir, 'projects'));
      if (stat.isDirectory()) found.push(dir);
    } catch {
      /* no projects/ subdir - not a Claude Code config dir */
    }
  }
  return found;
}

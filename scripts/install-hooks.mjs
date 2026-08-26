/**
 * Registers (or removes) PokeLab's Claude Code hooks.
 *
 * The JSONL watcher already sees every session on its own, so this is purely a
 * latency upgrade: hooks arrive the instant a tool call finishes rather than on
 * the next transcript flush, and they carry subagent identity that the
 * transcript does not expose cleanly. Events are deduped by `tool_use_id`.
 *
 * Claude Code supports native `http` hooks, so nothing is installed on disk -
 * settings simply point at the running server.
 *
 *   node scripts/install-hooks.mjs            # add
 *   node scripts/install-hooks.mjs --remove   # take them back out
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const PORT = process.env.POKELAB_PORT ?? '4444';
const URL = `http://localhost:${PORT}/hooks/claude`;
const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');

const EVENTS = [
  'PostToolUse',
  'SessionStart',
  'SessionEnd',
  'SubagentStart',
  'SubagentStop',
  'Notification',
  'Stop',
];

const remove = process.argv.includes('--remove');

/** True if this matcher group is one of ours, so we never touch other hooks. */
const isOurs = (group) =>
  Array.isArray(group?.hooks) &&
  group.hooks.some((h) => h?.type === 'http' && typeof h.url === 'string' && h.url.includes('/hooks/claude'));

async function readSettings() {
  try {
    const raw = await fs.readFile(SETTINGS, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw new Error(
      `Could not parse ${SETTINGS}. Fix or move it, then re-run.\n  ${err.message}`,
    );
  }
}

async function main() {
  const settings = await readSettings();
  settings.hooks ??= {};

  for (const event of EVENTS) {
    const existing = Array.isArray(settings.hooks[event]) ? settings.hooks[event] : [];
    // Drop any previous PokeLab entry so re-running is idempotent.
    const others = existing.filter((group) => !isOurs(group));

    if (remove) {
      if (others.length > 0) settings.hooks[event] = others;
      else delete settings.hooks[event];
      continue;
    }

    settings.hooks[event] = [
      ...others,
      { matcher: '*', hooks: [{ type: 'http', url: URL }] },
    ];
  }

  if (Object.keys(settings.hooks).length === 0) delete settings.hooks;

  await fs.mkdir(path.dirname(SETTINGS), { recursive: true });
  // Back up before the first write so a bad merge is always recoverable.
  try {
    await fs.copyFile(SETTINGS, `${SETTINGS}.agentshell-backup`);
  } catch {
    /* nothing to back up yet */
  }
  await fs.writeFile(SETTINGS, JSON.stringify(settings, null, 2) + '\n', 'utf8');

  console.log(
    remove
      ? `Removed PokeLab hooks from ${SETTINGS}`
      : `Installed PokeLab hooks into ${SETTINGS}\n  -> ${URL}\n\nRestart any running Claude Code sessions to pick them up.`,
  );
}

await main();

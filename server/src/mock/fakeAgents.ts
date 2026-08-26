import { activityForTool, targetForTool } from '@agentshell/shared';
import type { AgentStateManager } from '../state/agentStateManager.js';

/**
 * Synthetic sessions for developing the lab without live Claude Code work, and
 * for demoing. Enable with POKELAB_DEMO=1.
 */

const SCRIPT: Array<[string, Record<string, unknown>]> = [
  ['Read', { file_path: 'server/src/index.ts' }],
  ['Grep', { pattern: 'AgentState' }],
  ['Edit', { file_path: 'client/src/lab/Room.tsx' }],
  ['Bash', { command: 'npm run typecheck' }],
  ['Write', { file_path: 'shared/src/species.ts' }],
  ['Bash', { command: 'git status --short' }],
  ['WebSearch', { query: 'three.js instanced mesh' }],
  ['Glob', { pattern: 'client/**/*.tsx' }],
  ['Agent', { subagent_type: 'Explore', description: 'find sprite loader' }],
  ['Read', { file_path: 'client/src/lab/stations.ts' }],
  ['Bash', { command: 'npm test' }],
  ['Edit', { file_path: 'client/src/ui/PartyBar.tsx' }],
];

const PROJECTS = [
  'C:/Users/dev/pokelab',
  'C:/Users/dev/kanto-api',
  'C:/Users/dev/silph-co',
  'C:/Users/dev/oak-dex',
];

export function startFakeAgents(agents: AgentStateManager): () => void {
  const sessions = PROJECTS.map((cwd, i) => ({
    id: `demo-session-${i + 1}`,
    cwd,
    // Stagger so they don't all move in lockstep.
    step: i * 3,
    every: 2200 + i * 900,
  }));

  for (const s of sessions) {
    agents.ensure({ id: s.id, configDir: '.claude', cwd: s.cwd, model: 'claude-opus-5' });
  }

  const timers = sessions.map((s) =>
    setInterval(() => {
      const [tool, input] = SCRIPT[s.step++ % SCRIPT.length];
      agents.applyEvent({
        id: s.id,
        configDir: '.claude',
        cwd: s.cwd,
        eventId: `${s.id}-${s.step}`,
        tool,
        target: targetForTool(tool, input),
        activity: activityForTool(tool, input),
        tokens: 400 + Math.floor(Math.random() * 2000),
      });

      // Every Agent call also runs a short-lived helper, which shows up as the
      // trainer's Squirtle being out rather than as a trainer of its own.
      if (tool === 'Agent') {
        agents.addHelper({ id: s.id, configDir: '.claude', cwd: s.cwd });
        setTimeout(() => agents.removeHelper(s.id), 25_000).unref?.();
      }
    }, s.every),
  );

  for (const t of timers) t.unref?.();
  return () => timers.forEach(clearInterval);
}

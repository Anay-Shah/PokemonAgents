import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ServerMessage } from '@agentshell/shared';
import { AgentStateManager } from './state/agentStateManager.js';
import { ClaudeWatcher } from './watchers/claudeWatcher.js';
import { SessionRegistry } from './watchers/sessionRegistry.js';
import { hooksRoute } from './routes/hooks.js';
import { orchestrateRoute } from './routes/orchestrate.js';
import { fsRoute } from './routes/fs.js';
import { createPtyWss } from './routes/pty.js';
import { AgentOrchestrator } from './orchestrator/agentOrchestrator.js';
import { startFakeAgents } from './mock/fakeAgents.js';

const PORT = Number(process.env.POKELAB_PORT ?? 4444);
const DEMO = process.env.POKELAB_DEMO === '1' || process.argv.includes('--demo');

const agents = new AgentStateManager();
agents.start();

const app = new Hono();
app.use('*', cors());

const orchestrator = new AgentOrchestrator();

app.get('/api/health', (c) => c.json({ ok: true, demo: DEMO }));
app.get('/api/agents', (c) => c.json({ agents: agents.list() }));
app.route('/hooks', hooksRoute(agents));
app.route('/api/orchestrate', orchestrateRoute(orchestrator));
app.route('/api/fs', fsRoute());

const pty = createPtyWss();

const server = serve({ fetch: app.fetch, port: PORT }, (info) => {
  console.log(`\n  PokeLab server  →  http://localhost:${info.port}`);
  console.log(`  WebSocket       →  ws://localhost:${info.port}/ws`);
  console.log(`  PTY terminal    →  ws://localhost:${info.port}/ws/pty`);
  console.log(`  Hook endpoint   →  http://localhost:${info.port}/hooks/claude`);
  console.log(`  Orchestrator    →  http://localhost:${info.port}/api/orchestrate`);
  console.log(`  Filesystem      →  http://localhost:${info.port}/api/fs`);
});

/* ------------------------------------------------------------------ */
/* WebSocket fan-out                                                   */
/* ------------------------------------------------------------------ */

const wss = new WebSocketServer({ noServer: true });
const clients = new Set<WebSocket>();

server.on('upgrade', (req, socket, head) => {
  const url = req.url ?? '';
  if (url.startsWith('/ws/pty')) {
    pty.handle(req, socket as import('node:net').Socket, head);
  } else if (url.startsWith('/ws')) {
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  } else {
    socket.destroy();
  }
});

wss.on('connection', (ws) => {
  clients.add(ws);
  send(ws, { type: 'snapshot', agents: agents.list(), serverTime: Date.now() });
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
});

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(msg: ServerMessage): void {
  const payload = JSON.stringify(msg);
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(payload);
  }
}

agents.on('update', (agent) => broadcast({ type: 'update', agent }));
agents.on('event', (event) => broadcast({ type: 'event', event }));
agents.on('despawn', (id) => broadcast({ type: 'despawn', id }));
agents.on('badge', (e) => broadcast({ type: 'badge', ...e }));
orchestrator.on('dialogue', (dialogue) =>
  broadcast({ type: 'dialogue', dialogue }),
);
orchestrator.on('progress', (msg) => broadcast(msg));

/* ------------------------------------------------------------------ */
/* Sources                                                             */
/* ------------------------------------------------------------------ */

const watcher = new ClaudeWatcher(agents);
const configDirs = await watcher.start();

if (configDirs.length > 0) {
  console.log(`  Watching        →  ${configDirs.join(', ')}`);
} else {
  console.log('  Watching        →  no ~/.claude* config dirs found');
}

// Authoritative liveness, if the CLI is available. Skipped in demo mode, where
// the synthetic sessions are not real processes and would be pruned instantly.
const registry = new SessionRegistry(agents);
if (!DEMO) {
  console.log('  Session registry →  claude agents --json');
  registry.start();
}

if (DEMO) {
  console.log('  Demo mode       →  synthetic agents enabled\n');
  startFakeAgents(agents);
} else {
  console.log('');
}

const shutdown = async (): Promise<void> => {
  agents.stop();
  registry.stop();
  await watcher.stop();
  server.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import * as nodePty from 'node-pty';

type ClientMsg =
  | { type: 'data'; data: string }
  | { type: 'resize'; cols: number; rows: number };

function attachPty(ws: WebSocket, cwd: string): void {
  const shell = process.env.SHELL ?? '/bin/zsh';

  let term: nodePty.IPty;
  try {
    term = nodePty.spawn(shell, [], {
      name: 'xterm-256color',
      cols: 220,
      rows: 50,
      cwd,
      env: process.env as Record<string, string>,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'data', data: `\r\n\x1b[31mFailed to spawn shell: ${msg}\x1b[0m\r\n` }));
      ws.close();
    }
    return;
  }

  const sendData = (data: string): void => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'data', data }));
  };

  term.onData(sendData);

  term.onExit(({ exitCode }) => {
    sendData(`\r\n\x1b[33m[process exited with code ${exitCode}]\x1b[0m\r\n`);
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as ClientMsg;
      if (msg.type === 'data') {
        term.write(msg.data);
      } else if (msg.type === 'resize') {
        term.resize(Math.max(2, msg.cols), Math.max(2, msg.rows));
      }
    } catch { /* malformed — ignore */ }
  });

  const cleanup = (): void => {
    try { term.kill(); } catch { /* already dead */ }
  };
  ws.on('close', cleanup);
  ws.on('error', cleanup);
}

/**
 * Creates a WebSocketServer that handles /ws/pty upgrades.
 * Each connection spawns a real PTY shell in the requested cwd.
 */
export function createPtyWss(): {
  handle: (req: IncomingMessage, socket: Socket, head: Buffer) => void;
} {
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const cwd = url.searchParams.get('cwd') ?? process.cwd();
    attachPty(ws, cwd);
  });

  return {
    handle: (req, socket, head) => {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    },
  };
}

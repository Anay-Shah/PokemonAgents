import { useEffect } from 'react';
import type { ServerMessage } from '@agentshell/shared';
import { actions } from '../state/gameStore.js';

/**
 * Keeps the roster in sync with the server, reconnecting with backoff so the
 * dashboard survives a server restart without a page reload.
 */

const URL =
  import.meta.env.VITE_POKELAB_WS ?? `ws://${location.hostname}:4444/ws`;

export function useAgentSocket(): void {
  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry = 0;
    let reconnectTimer: number | undefined;
    let closed = false;

    const connect = (): void => {
      socket = new WebSocket(URL);

      socket.onopen = () => {
        retry = 0;
        actions.setConnected(true);
      };

      socket.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(ev.data as string) as ServerMessage;
        } catch {
          return;
        }
        handle(msg);
      };

      socket.onclose = () => {
        actions.setConnected(false);
        if (closed) return;
        retry = Math.min(retry + 1, 6);
        reconnectTimer = window.setTimeout(connect, 400 * 2 ** (retry - 1));
      };

      socket.onerror = () => socket?.close();
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);
}

function handle(msg: ServerMessage): void {
  switch (msg.type) {
    case 'snapshot':
      actions.replaceAgents(msg.agents);
      break;

    case 'update':
      actions.upsertAgent(msg.agent);
      break;

    case 'despawn':
      actions.removeAgent(msg.id);
      break;

    case 'event':
      actions.pushEvent(msg.event);
      break;

    case 'badge':
      actions.celebrate(msg.id);
      break;

    case 'dialogue':
      actions.pushDialogue(msg.dialogue);
      break;

    case 'runProgress':
      actions.pushRunProgress(msg);
      break;
  }
}

import { useSyncExternalStore } from 'react';
import type { AgentState, ToolEvent } from '@pokelab/shared';

/**
 * Two kinds of state live here, deliberately separated:
 *
 * - `live` is mutated every frame by the 3D scene (player position, which agent
 *   is in range). It never triggers a React render.
 * - the subscribable store holds things the React overlay renders from (the
 *   agent roster, the activity feed, the open dialogue).
 */

export interface LiveState {
  /** Player trainer position in world space. */
  playerX: number;
  playerZ: number;
  /** 0 down, 1 left, 2 right, 3 up. */
  playerFacing: 0 | 1 | 2 | 3;
  playerMoving: boolean;
  /** Id of the agent or NPC currently within interaction range, if any. */
  nearbyId: string | null;
  nearbyLabel: string | null;
  /** Camera follows the trainer when true, free-orbits the lab when false. */
  followPlayer: boolean;
  /** Live world positions of every character, for proximity checks. */
  positions: Map<string, { x: number; z: number; label: string }>;
}

export const live: LiveState = {
  playerX: 0,
  playerZ: 0,
  playerFacing: 3,
  playerMoving: false,
  nearbyId: null,
  nearbyLabel: null,
  followPlayer: true,
  positions: new Map(),
};

export interface Dialogue {
  speaker: string;
  lines: string[];
}

export interface StoreState {
  agents: Map<string, AgentState>;
  feed: ToolEvent[];
  connected: boolean;
  dialogue: Dialogue | null;
  selectedId: string | null;
  /** Trainer ids currently showing a badge-earned celebration. */
  celebrating: Set<string>;
}

const FEED_LIMIT = 40;

let state: StoreState = {
  agents: new Map(),
  feed: [],
  connected: false,
  dialogue: null,
  selectedId: null,
  celebrating: new Set(),
};

const listeners = new Set<() => void>();

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState(): StoreState {
  return state;
}

/**
 * The overlay re-renders on any store change. At this scale - a few dozen
 * agents updating about once a second - that is cheaper than the bookkeeping a
 * selector-based store would need, and the 3D scene reads from `live` instead.
 */
export function useStore(): StoreState {
  return useSyncExternalStore(subscribe, getState, getState);
}

function set(patch: Partial<StoreState>): void {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export const actions = {
  setConnected(connected: boolean): void {
    set({ connected });
  },

  replaceAgents(list: AgentState[]): void {
    set({ agents: new Map(list.map((a) => [a.id, a])) });
  },

  upsertAgent(agent: AgentState): void {
    const agents = new Map(state.agents);
    agents.set(agent.id, agent);
    set({ agents });
  },

  removeAgent(id: string): void {
    const agents = new Map(state.agents);
    agents.delete(id);
    const selectedId = state.selectedId === id ? null : state.selectedId;
    set({ agents, selectedId });
  },

  pushEvent(event: ToolEvent): void {
    set({ feed: [event, ...state.feed].slice(0, FEED_LIMIT) });
  },

  /** Highlight a trainer briefly when they earn a badge. */
  celebrate(id: string): void {
    const celebrating = new Set(state.celebrating);
    celebrating.add(id);
    set({ celebrating });
    setTimeout(() => {
      const next = new Set(getState().celebrating);
      next.delete(id);
      set({ celebrating: next });
    }, 3000);
  },

  openDialogue(dialogue: Dialogue): void {
    set({ dialogue });
  },

  closeDialogue(): void {
    set({ dialogue: null });
  },

  select(id: string | null): void {
    set({ selectedId: id });
  },
};

import { useSyncExternalStore } from 'react';
import type { AgentState, ToolEvent, AgentDialogue, RunProgressMessage } from '@agentshell/shared';
import { DEFAULT_MAP_ID, type MapId } from '../lab/maps/index.js';

/**
 * Two kinds of state live here, deliberately separated:
 *
 * - `live` is mutated every frame by the 3D scene (player position, which agent
 *   is in range). It never triggers a React render.
 * - the subscribable store holds things the React overlay renders from (the
 *   agent roster, the activity feed, the open dialogue).
 */

export type ViewMode = 'first' | 'third' | 'front' | 'orbit';

export const VIEW_LABEL: Record<ViewMode, string> = {
  first: 'FIRST PERSON',
  third: 'THIRD PERSON',
  front: 'FRONT VIEW',
  orbit: 'FREE ORBIT',
};

export interface LiveState {
  playerX: number;
  playerZ: number;
  playerFacing: 0 | 1 | 2 | 3;
  playerMoving: boolean;
  nearbyId: string | null;
  nearbyLabel: string | null;
  followPlayer: boolean;
  viewMode: ViewMode;
  viewModeChangedAt: number;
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
  viewMode: 'orbit',
  viewModeChangedAt: 0,
  positions: new Map(),
};

export interface Dialogue {
  speaker: string;
  lines: string[];
}

/**
 * One workspace tab in the chalkboard control panel.
 *
 * Each tab represents a project directory. Tasks submitted from a tab run
 * `claude -p` in that directory; stdout streams into the tab's own log.
 */
export interface WorkspaceTab {
  id: string;
  /** Editable display name, defaulting to the basename of `cwd`. */
  label: string;
  /** Absolute path this tab operates in. */
  cwd: string;
  /** The run currently attached to this tab, if any. */
  activeRunId: string | null;
  /** Last 200 stdout lines from the active (or most recent) run. */
  runLog: string[];
  /** True once the run has completed or been stopped. */
  isDone: boolean;
}

const STORAGE_KEY = 'agentshell-tabs';
const LOG_LIMIT = 200;

/** Restore tabs from localStorage. Returns null if missing or malformed. */
function loadTabs(): { tabs: WorkspaceTab[]; activeTabId: string | null } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray((parsed as Record<string, unknown>).tabs)
    )
      return null;
    return parsed as { tabs: WorkspaceTab[]; activeTabId: string | null };
  } catch {
    return null;
  }
}

function saveTabs(tabs: WorkspaceTab[], activeTabId: string | null): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tabs, activeTabId }));
  } catch {
    /* storage full or unavailable */
  }
}

function makeTab(cwd: string): WorkspaceTab {
  return {
    id: crypto.randomUUID(),
    label: cwd.split('/').filter(Boolean).pop() ?? cwd,
    cwd,
    activeRunId: null,
    runLog: [],
    isDone: false,
  };
}

/** Restore tabs from localStorage, stripping per-run runtime state. */
function initTabs(): { tabs: WorkspaceTab[]; activeTabId: string | null } {
  const saved = loadTabs();
  if (saved && saved.tabs.length > 0) {
    // Clear runtime-only state that shouldn't persist across page loads.
    const tabs = saved.tabs.map((t) => ({
      ...t,
      activeRunId: null,
      runLog: [],
      isDone: false,
    }));
    const activeTabId =
      saved.activeTabId && tabs.some((t) => t.id === saved.activeTabId)
        ? saved.activeTabId
        : tabs[0].id;
    return { tabs, activeTabId };
  }
  // First load: create a placeholder tab; cwd is set to server default once
  // the client fetches /api/fs/root.
  const defaultTab = makeTab('/');
  return { tabs: [defaultTab], activeTabId: defaultTab.id };
}

export interface StoreState {
  agents: Map<string, AgentState>;
  feed: ToolEvent[];
  connected: boolean;
  dialogue: Dialogue | null;
  selectedId: string | null;
  celebrating: Set<string>;
  mapId: MapId;
  agentDialogues: AgentDialogue[];
  /** True while the chalkboard control panel is open. */
  chalkboardOpen: boolean;
  /** Workspace tabs in the chalkboard panel. */
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  /**
   * Maps runId → tabId so incoming `runProgress` WebSocket messages can be
   * routed to the correct tab without scanning the whole tab list each time.
   */
  runIdToTabId: Map<string, string>;
}

const FEED_LIMIT = 40;

const { tabs: initialTabs, activeTabId: initialActiveTabId } = initTabs();

let state: StoreState = {
  agents: new Map(),
  feed: [],
  connected: false,
  dialogue: null,
  selectedId: null,
  celebrating: new Set(),
  mapId: DEFAULT_MAP_ID,
  agentDialogues: [],
  chalkboardOpen: false,
  tabs: initialTabs,
  activeTabId: initialActiveTabId,
  runIdToTabId: new Map(),
};

const listeners = new Set<() => void>();

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState(): StoreState {
  return state;
}

export function useStore(): StoreState {
  return useSyncExternalStore(subscribe, getState, getState);
}

function set(patch: Partial<StoreState>): void {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
  // Persist tab layout whenever it changes.
  if (patch.tabs !== undefined || patch.activeTabId !== undefined) {
    saveTabs(state.tabs, state.activeTabId);
  }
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

  setMap(mapId: MapId): void {
    if (mapId === state.mapId) return;
    set({ mapId, dialogue: null });
  },

  openChalkboard(): void {
    set({ chalkboardOpen: true });
  },

  closeChalkboard(): void {
    set({ chalkboardOpen: false });
  },

  /* ---------------------------------------------------------------- */
  /* Tab management                                                    */
  /* ---------------------------------------------------------------- */

  /** Add a new tab. If cwd is omitted it clones the active tab's cwd. */
  addTab(cwd?: string): void {
    const activeCwd =
      cwd ?? state.tabs.find((t) => t.id === state.activeTabId)?.cwd ?? '/';
    const tab = makeTab(activeCwd);
    const tabs = [...state.tabs, tab];
    set({ tabs, activeTabId: tab.id });
  },

  closeTab(id: string): void {
    const tabs = state.tabs.filter((t) => t.id !== id);
    if (tabs.length === 0) {
      // Always keep at least one tab.
      const fresh = makeTab('/');
      set({ tabs: [fresh], activeTabId: fresh.id });
      return;
    }
    let activeTabId = state.activeTabId;
    if (activeTabId === id) {
      const idx = state.tabs.findIndex((t) => t.id === id);
      activeTabId = (tabs[idx] ?? tabs[idx - 1])?.id ?? tabs[0].id;
    }
    set({ tabs, activeTabId });
  },

  setActiveTab(id: string): void {
    if (state.tabs.some((t) => t.id === id)) set({ activeTabId: id });
  },

  setTabCwd(id: string, cwd: string): void {
    const tabs = state.tabs.map((t) =>
      t.id !== id
        ? t
        : {
            ...t,
            cwd,
            label: cwd.split('/').filter(Boolean).pop() ?? cwd,
          },
    );
    set({ tabs });
  },

  setTabLabel(id: string, label: string): void {
    const tabs = state.tabs.map((t) => (t.id !== id ? t : { ...t, label }));
    set({ tabs });
  },

  /** Call this when a run starts so progress messages route to the right tab. */
  setTabRunId(tabId: string, runId: string): void {
    const runIdToTabId = new Map(state.runIdToTabId);
    runIdToTabId.set(runId, tabId);
    const tabs = state.tabs.map((t) =>
      t.id !== tabId
        ? t
        : { ...t, activeRunId: runId, runLog: [], isDone: false },
    );
    set({ tabs, runIdToTabId });
  },

  /** Route a stdout line to the correct tab. */
  pushRunProgress(msg: RunProgressMessage): void {
    const tabId = state.runIdToTabId.get(msg.runId);
    if (!tabId) return;
    const tabs = state.tabs.map((t) => {
      if (t.id !== tabId) return t;
      const runLog = [...t.runLog, msg.line].slice(-LOG_LIMIT);
      const isDone = msg.done === true;
      return { ...t, runLog, isDone, activeRunId: isDone ? t.activeRunId : t.activeRunId };
    });
    set({ tabs });
  },

  pushDialogue(dialogue: AgentDialogue): void {
    set({
      agentDialogues: [dialogue, ...state.agentDialogues].slice(0, FEED_LIMIT),
    });
  },

  /** Set the cwd of the first (default) tab to the server's process.cwd(). */
  setDefaultCwd(cwd: string): void {
    if (state.tabs.length !== 1 || state.tabs[0].cwd !== '/') return;
    const tabs = [{ ...state.tabs[0], cwd, label: cwd.split('/').filter(Boolean).pop() ?? cwd }];
    set({ tabs });
  },
};

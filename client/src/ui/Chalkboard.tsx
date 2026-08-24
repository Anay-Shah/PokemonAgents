import { useCallback, useEffect, useRef, useState } from 'react';
import { actions, useStore, type WorkspaceTab } from '../state/gameStore.js';

/**
 * Oak's Research Board — a multi-tab workspace control panel.
 *
 * Each tab is an independent project directory. Within a tab you can:
 *   - Browse the filesystem (left panel)
 *   - Watch live stdout from Oak's agent (right panel)
 *   - Submit a task and stop running agents (bottom bar)
 *
 * Opened by walking up to Oak or the chalkboard tile and pressing Space.
 * Closed by pressing Escape or clicking ✕.
 */

const API = import.meta.env.VITE_POKELAB_API ?? `http://${location.hostname}:4444`;

interface FsEntry {
  name: string;
  isDir: boolean;
}

/* ------------------------------------------------------------------ */
/* File browser                                                        */
/* ------------------------------------------------------------------ */

function FileBrowser({ tab }: { tab: WorkspaceTab }): React.JSX.Element {
  const [entries, setEntries] = useState<FsEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (dir: string) => {
      setLoading(true);
      try {
        const res = await fetch(`${API}/api/fs?path=${encodeURIComponent(dir)}`);
        const data = (await res.json()) as { entries?: FsEntry[]; error?: string };
        setEntries(data.entries ?? []);
      } catch {
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(tab.cwd);
  }, [tab.cwd, load]);

  const navigateTo = (path: string): void => {
    actions.setTabCwd(tab.id, path);
  };

  const navigateUp = (): void => {
    const parent = tab.cwd.split('/').slice(0, -1).join('/') || '/';
    navigateTo(parent);
  };

  return (
    <div className="board-browser">
      <button className="board-browser__up" onClick={navigateUp} title="Parent directory">
        ← UP
      </button>
      {loading ? (
        <div className="board-browser__loading">...</div>
      ) : (
        <div className="board-browser__list">
          {entries.map((e) => (
            <button
              key={e.name}
              className={`board-browser__entry ${e.isDir ? 'board-browser__entry--dir' : 'board-browser__entry--file'}`}
              onClick={() => {
                if (e.isDir) navigateTo(`${tab.cwd}/${e.name}`.replace(/\/+/g, '/'));
              }}
              disabled={!e.isDir}
              title={e.name}
            >
              {e.isDir ? '▸ ' : '  '}{e.name}
            </button>
          ))}
          {entries.length === 0 && !loading && (
            <span className="board-browser__empty">Empty</span>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Run log                                                             */
/* ------------------------------------------------------------------ */

function RunLog({ tab }: { tab: WorkspaceTab }): React.JSX.Element {
  const logRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const updateScroll = (): void => {
    const el = logRef.current;
    if (!el) return;
    setCanScrollUp(el.scrollTop > 8);
    setCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 8);
  };

  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    updateScroll();
  }, [tab.runLog.length]);

  if (tab.runLog.length === 0) {
    return (
      <div className="board-log board-log--empty">
        <span>No active task.</span>
        <span>Type a task below and press GO.</span>
      </div>
    );
  }

  return (
    <div className="board-log-wrap">
      {canScrollUp && <div className="board-fade board-fade--top" />}
      <div className="board-log" ref={logRef} onScroll={updateScroll}>
        {tab.runLog.map((line, i) => (
          <div
            key={i}
            className={`board-log__line ${line.startsWith('—') ? 'board-log__line--status' : ''}`}
          >
            <span className="board-log__prompt">›</span>
            {line}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      {canScrollDown && <div className="board-fade board-fade--bottom" />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Breadcrumb                                                          */
/* ------------------------------------------------------------------ */

function Breadcrumb({ tab }: { tab: WorkspaceTab }): React.JSX.Element {
  const parts = tab.cwd.split('/').filter(Boolean);
  return (
    <div className="board-breadcrumb">
      <button
        className="board-breadcrumb__seg"
        onClick={() => actions.setTabCwd(tab.id, '/')}
      >
        /
      </button>
      {parts.map((part, i) => {
        const path = '/' + parts.slice(0, i + 1).join('/');
        return (
          <span key={path}>
            <span className="board-breadcrumb__sep">▸</span>
            <button
              className="board-breadcrumb__seg"
              onClick={() => actions.setTabCwd(tab.id, path)}
            >
              {part}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Task input row                                                      */
/* ------------------------------------------------------------------ */

function TaskRow({ tab }: { tab: WorkspaceTab }): React.JSX.Element {
  const [task, setTask] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const isRunning = !!tab.activeRunId && !tab.isDone;

  const submit = async (): Promise<void> => {
    if (!task.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/api/orchestrate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: task.trim(), cwd: tab.cwd, mode: 'single' }),
      });
      const data = (await res.json()) as { ok: boolean; runId?: string };
      if (data.ok && data.runId) {
        actions.setTabRunId(tab.id, data.runId);
        setTask('');
      }
    } finally {
      setSubmitting(false);
      inputRef.current?.focus();
    }
  };

  const stop = async (): Promise<void> => {
    if (!tab.activeRunId) return;
    await fetch(`${API}/api/orchestrate/${tab.activeRunId}/stop`, { method: 'POST' });
  };

  return (
    <div className="board-task-row">
      <input
        ref={inputRef}
        className="board-task-row__input"
        type="text"
        placeholder="Describe a task for Oak's agent…"
        value={task}
        onChange={(e) => setTask(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && task.trim()) { e.preventDefault(); void submit(); }
          if (e.key === 'Escape') { e.stopPropagation(); actions.closeChalkboard(); }
          e.stopPropagation();
        }}
        disabled={submitting}
      />
      {isRunning ? (
        <button className="board-task-row__stop" onClick={() => void stop()}>
          ■ STOP
        </button>
      ) : (
        <button
          className="board-task-row__go"
          onClick={() => void submit()}
          disabled={!task.trim() || submitting}
        >
          GO
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tab bar                                                             */
/* ------------------------------------------------------------------ */

function TabBar({ tabs, activeTabId }: { tabs: WorkspaceTab[]; activeTabId: string | null }): React.JSX.Element {
  return (
    <div className="board-tabs">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className={`board-tabs__tab ${tab.id === activeTabId ? 'board-tabs__tab--active' : ''}`}
        >
          <button
            className="board-tabs__label"
            onClick={() => actions.setActiveTab(tab.id)}
            title={tab.cwd}
          >
            {tab.isDone ? '■ ' : tab.activeRunId ? '▶ ' : ''}{tab.label}
          </button>
          <button
            className="board-tabs__close"
            onClick={(e) => { e.stopPropagation(); actions.closeTab(tab.id); }}
            title="Close tab"
          >
            ✕
          </button>
        </div>
      ))}
      <button
        className="board-tabs__add"
        onClick={() => actions.addTab()}
        title="New tab"
      >
        +
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Root                                                                */
/* ------------------------------------------------------------------ */

export function Chalkboard(): React.JSX.Element | null {
  const { chalkboardOpen, tabs, activeTabId } = useStore();
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  // Fetch server CWD on first open if tab is still at placeholder '/'.
  useEffect(() => {
    if (!chalkboardOpen) return;
    if (tabs.length === 1 && tabs[0].cwd === '/') {
      void fetch(`${API}/api/fs/root`)
        .then((r) => r.json())
        .then((d: unknown) => {
          if (d && typeof d === 'object' && 'cwd' in d && typeof (d as { cwd: unknown }).cwd === 'string') {
            actions.setDefaultCwd((d as { cwd: string }).cwd);
          }
        })
        .catch(() => {});
    }
  }, [chalkboardOpen, tabs]);

  // Escape closes.
  useEffect(() => {
    if (!chalkboardOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        actions.closeChalkboard();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [chalkboardOpen]);

  if (!chalkboardOpen || !activeTab) return null;

  return (
    <div className="board-overlay">
      <div className="board-overlay__panel">

        {/* Header: tab bar + close */}
        <div className="board-overlay__header">
          <span className="board-overlay__title">● OAK'S RESEARCH BOARD</span>
          <TabBar tabs={tabs} activeTabId={activeTabId} />
          <button className="board-overlay__close" onClick={() => actions.closeChalkboard()}>✕</button>
        </div>

        {/* Body: file browser (left) + run log (right) */}
        <div className="board-overlay__body">
          <FileBrowser tab={activeTab} />
          <div className="board-overlay__log-col">
            <RunLog tab={activeTab} />
          </div>
        </div>

        {/* Footer: breadcrumb + task input */}
        <div className="board-overlay__footer">
          <Breadcrumb tab={activeTab} />
          <TaskRow tab={activeTab} />
          <div className="board-overlay__hints">
            <span><b>ESC</b> CLOSE</span>
          </div>
        </div>

      </div>
    </div>
  );
}

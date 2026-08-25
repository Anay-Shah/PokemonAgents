import { useCallback, useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { actions, useStore, type WorkspaceTab } from '../state/gameStore.js';

/**
 * Oak's Lab Terminal — a real PTY session embedded in the chalkboard panel.
 *
 * Each tab gets its own shell via the /ws/pty WebSocket endpoint, backed by
 * node-pty on the server. Permission prompts, colours, cursor movement — all
 * native. Type `claude` to start an interactive Claude Code session.
 */

const API_BASE = import.meta.env.VITE_POKELAB_API ?? `http://${location.hostname}:4444`;
const WS_BASE = API_BASE.replace(/^http/, 'ws');

const POKEMON_THEME = {
  background: '#06091a',
  foreground: '#dce8f8',
  cursor: '#f8d24a',      // gold cursor — like a GBA select highlight
  cursorAccent: '#06091a',
  selectionBackground: '#2f6bb0',
  selectionForeground: '#f8f8f8',
  black: '#06091a',
  red: '#e2584a',
  green: '#4ec9a6',
  yellow: '#f8d24a',
  blue: '#5aa0e0',
  magenta: '#a070d0',
  cyan: '#38b0c8',
  white: '#dce8f8',
  brightBlack: '#2a3860',
  brightRed: '#ff7870',
  brightGreen: '#70e8c0',
  brightYellow: '#ffd870',
  brightBlue: '#88c0f8',
  brightMagenta: '#c898f8',
  brightCyan: '#60d0e0',
  brightWhite: '#f8f8f8',
};

interface TermSession {
  terminal: Terminal;
  fitAddon: FitAddon;
  ws: WebSocket;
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
            {tab.label}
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
        title="New terminal"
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

  // Keyed by tab.id — lives outside React render cycle so terminals are stable
  const sessions = useRef(new Map<string, TermSession>());
  const containerRefs = useRef(new Map<string, HTMLDivElement>());
  const panelRef = useRef<HTMLDivElement>(null);

  /* ----------------------------------------------------------------
   * Create a PTY session for a tab and mount xterm into its container.
   * ---------------------------------------------------------------- */
  const initSession = useCallback((tab: WorkspaceTab, el: HTMLDivElement): void => {
    if (sessions.current.has(tab.id)) return;

    const fitAddon = new FitAddon();
    const terminal = new Terminal({
      theme: POKEMON_THEME,
      fontFamily: '"Cascadia Code", "JetBrains Mono", "Fira Code", "Consolas", monospace',
      fontSize: 13,
      lineHeight: 1.25,
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 5000,
      allowTransparency: false,
    });
    terminal.loadAddon(fitAddon);
    terminal.open(el);
    fitAddon.fit();

    const ws = new WebSocket(`${WS_BASE}/ws/pty?cwd=${encodeURIComponent(tab.cwd)}`);

    ws.onopen = (): void => {
      // Sync the terminal dimensions with the PTY on connect
      ws.send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }));
    };

    ws.onmessage = (e): void => {
      try {
        const msg = JSON.parse(e.data as string) as { type: string; data?: string };
        if (msg.type === 'data' && typeof msg.data === 'string') {
          terminal.write(msg.data);
        }
      } catch { /* ignore */ }
    };

    ws.onclose = (): void => {
      terminal.write('\r\n\x1b[33m[disconnected — refresh to reconnect]\x1b[0m\r\n');
    };

    // Keystrokes → PTY
    terminal.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data }));
      }
    });

    // Resize → PTY
    terminal.onResize(({ cols, rows }) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });

    sessions.current.set(tab.id, { terminal, fitAddon, ws });
  }, []);

  /* ----------------------------------------------------------------
   * Initialize sessions for any tabs whose container divs are ready.
   * Runs after every render so newly added tabs get picked up.
   * ---------------------------------------------------------------- */
  useEffect(() => {
    if (!chalkboardOpen) return;
    for (const tab of tabs) {
      if (sessions.current.has(tab.id)) continue;
      const el = containerRefs.current.get(tab.id);
      if (el) initSession(tab, el);
    }
  });

  /* ----------------------------------------------------------------
   * Clean up sessions for tabs that have been removed.
   * ---------------------------------------------------------------- */
  useEffect(() => {
    for (const [id, session] of sessions.current) {
      if (!tabs.some((t) => t.id === id)) {
        session.terminal.dispose();
        session.ws.close();
        sessions.current.delete(id);
        containerRefs.current.delete(id);
      }
    }
  }, [tabs]);

  /* ----------------------------------------------------------------
   * Fit the active terminal whenever the active tab changes or the
   * panel opens. Deferred one frame so CSS display:flex has applied.
   * ---------------------------------------------------------------- */
  const fitActive = useCallback((): void => {
    const session = activeTabId ? sessions.current.get(activeTabId) : undefined;
    if (!session) return;
    requestAnimationFrame(() => {
      try { session.fitAddon.fit(); } catch { /* ignore if el is hidden */ }
    });
  }, [activeTabId]);

  useEffect(() => { fitActive(); }, [activeTabId, chalkboardOpen, fitActive]);

  /* ----------------------------------------------------------------
   * Refit when the panel itself is resized (e.g. window resize).
   * ---------------------------------------------------------------- */
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const ro = new ResizeObserver(fitActive);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitActive]);

  /* ----------------------------------------------------------------
   * Escape closes the panel (but only if xterm isn't capturing Escape
   * itself — xterm eats the event via its own listener so we use the
   * capture phase here just for the overlay dismiss).
   * ---------------------------------------------------------------- */
  useEffect(() => {
    if (!chalkboardOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      // Don't intercept Escape when the terminal has focus — the user might
      // be using it inside an app (e.g. vim). Only close when the panel
      // chrome (not the xterm canvas) is the active element.
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (e.key === 'Escape' && tag !== 'canvas') {
        e.preventDefault();
        e.stopPropagation();
        actions.closeChalkboard();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [chalkboardOpen]);

  /* ----------------------------------------------------------------
   * Fetch the server's working directory on first open so the default
   * tab doesn't start at '/'.
   * ---------------------------------------------------------------- */
  useEffect(() => {
    if (!chalkboardOpen) return;
    if (tabs.length === 1 && tabs[0].cwd === '/') {
      void fetch(`${API_BASE}/api/fs/root`)
        .then((r) => r.json())
        .then((d: unknown) => {
          if (d && typeof d === 'object' && 'cwd' in d && typeof (d as { cwd: unknown }).cwd === 'string') {
            actions.setDefaultCwd((d as { cwd: string }).cwd);
          }
        })
        .catch(() => {});
    }
  }, [chalkboardOpen, tabs]);

  /* ----------------------------------------------------------------
   * Send `claude` to the active terminal.
   * ---------------------------------------------------------------- */
  const launchClaude = (): void => {
    const session = activeTabId ? sessions.current.get(activeTabId) : undefined;
    if (!session) return;
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(JSON.stringify({ type: 'data', data: 'claude\n' }));
    }
  };

  // Keep the component mounted at all times so xterm stays attached to its
  // DOM elements. Returning null tears down the divs and xterm loses its
  // canvas, causing a blank screen on re-open. Hide with CSS instead.
  return (
    <div
      className="board-overlay"
      style={{ display: chalkboardOpen ? undefined : 'none' }}
      onClick={(e) => { if (e.target === e.currentTarget) actions.closeChalkboard(); }}
    >
      <div className="board-overlay__panel" ref={panelRef}>

        {/* ── Header ── */}
        <div className="board-overlay__header">
          <span className="board-overlay__title">
            <span className="board-overlay__dot" />
            OAK'S PC
          </span>
          <TabBar tabs={tabs} activeTabId={activeTabId} />
          <button className="board-overlay__close" onClick={() => actions.closeChalkboard()}>✕</button>
        </div>

        {/* ── Terminal body — one container per tab, stacked ── */}
        <div className="board-overlay__body">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              ref={(el) => {
                if (el) {
                  containerRefs.current.set(tab.id, el);
                  // initSession guards against double-init internally
                  initSession(tab, el);
                }
              }}
              className="board-terminal"
              style={{ display: tab.id === activeTabId ? 'flex' : 'none' }}
            />
          ))}
        </div>

        {/* ── Footer ── */}
        <div className="board-overlay__footer">
          <div className="board-overlay__hints">
            <span><b>ESC</b> CLOSE (when shell focused, click outside first)</span>
            <span className="board-overlay__hint-sep">·</span>
            <span><b>+</b> NEW TAB</span>
          </div>
          <button className="board-launch-btn" onClick={launchClaude} title="Send 'claude' to the active terminal">
            ▶ LAUNCH CLAUDE
          </button>
        </div>

      </div>
    </div>
  );
}

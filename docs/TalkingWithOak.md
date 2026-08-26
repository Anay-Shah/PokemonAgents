# TalkingWithOak — Claude Code Wrapper: Chalkboard Prop + Bill's PC Terminal

## Context

AgentShell currently observes Claude Code sessions read-only. The BUILDING.md roadmap calls for
making it a controller: walk up to Prof. Oak, assign a task, watch a new trainer (agent) walk
into the lab and start working. The UI hook for this is a chalkboard prop placed beside Oak —
interact with it to open a Bill's PC-styled terminal overlay where you type a task and route it
to an existing session or spawn a fresh one.

---

## What gets built

### 1. Chalkboard prop (3D scene)
A new furniture tile `'chalkboard'` placed on the wall to Oak's left in `oakLab.ts`.
Rendered as a dark-green wall panel with chalk-white "TASK PC" lettering — generated
procedurally in `textures.ts` the same way every other tile art is.

**Files touched:**
- `client/src/lab/maps/types.ts` — add `'chalkboard'` to `TileKind`
- `client/src/lab/textures.ts` — draw chalkboard texture in the tile atlas
- `client/src/lab/maps/oakLab.ts` — add `'K'` → `'chalkboard'` to legend; place it in ROWS;
  set height (≈2.0, wall-mounted feel), mark not-walkable, not emissive
- `client/src/lab/maps/oakLab.ts` NPCS — add a marker NPC in front of the board
  with `cast: 'chalkboard'` and `action: 'terminal'` (see step 2)

### 2. Interactable NPC extension
The existing Npc interface has `line: string`. Extend it with an optional `action` field.
When `interact()` sees `action: 'terminal'` it dispatches `openTerminal()` instead of
`openDialogue()`.

**Files touched:**
- `client/src/lab/maps/types.ts` — add `action?: 'terminal'` to `Npc`
- `client/src/lab/people.ts` — add `'chalkboard'` to `CastId`; map it to a blank/indicator
  sheet (the board tile IS the visual; the NPC is just an interaction trigger)
- `client/src/lab/LabRenderer.ts` (`interact()`, ~line 629) — check `npc.action === 'terminal'`
  and call `actions.openTerminal()` instead of `actions.openDialogue()`

### 3. State — terminal open/close
Add two fields to `StoreState` and two actions to `gameStore.ts`:
```
terminalOpen: boolean
openTerminal(): void      // sets terminalOpen true, blocks player movement
closeTerminal(): void     // sets terminalOpen false
```
While terminal is open, Escape closes it (same pattern as Textbox uses Space/Enter).

**Files touched:**
- `client/src/state/gameStore.ts`

### 4. Bill's PC Terminal panel (React)
New component `client/src/ui/TerminalPanel.tsx`. Mounts when `terminalOpen === true`.

**Visual design — Bill's PC aesthetic:**
```
┌─────────────────────────────────────────────────────┐
│  OAK's TASK PC                          [B] BACK    │
├──────────────────┬──────────────────────────────────┤
│  ACTIVE SESSIONS │  > RESEARCH TERMINAL             │
│                  │  ─────────────────────────────── │
│  ◆ CHAMPION      │  [17:42] Assigned: refactor team │
│    (this session)│  [17:43] CHAMPION accepted task  │
│                  │  [17:44] Spawned: NEW AGENT      │
│  ◆ SCIENTIST     │                                  │
│    (idle)        │                                  │
│                  │  ─────────────────────────────── │
│  [ NEW AGENT ]   │  TARGET: CHAMPION          [▼]   │
│                  │  > _                             │
└──────────────────┴──────────────────────────────────┘
```

- Dark navy background (`#1a1a3e`) — Bill's PC palette
- Pixel/monospace font, white/cream text, green accent for active session
- Left column: list of live sessions from `store.agents`, plus a "NEW AGENT" option
- Right column: submission history log (stored in component state, not server) + prompt input
- Bottom right: `TARGET` selector (which session), text input, Enter submits
- `B` key or Escape closes — same key FRLG uses to back out of PC
- `.frlg-box` border chrome for consistency

**Files touched:**
- `client/src/ui/TerminalPanel.tsx` — new file
- `client/src/ui/overlay.css` — terminal panel layout and Bill's PC colour vars
- `client/src/ui/Overlay.tsx` — render `<TerminalPanel />` when `terminalOpen`

### 5. Task submission — client fetch helper
Simple `fetch` to a new REST endpoint. No WebSocket upgrade needed.

```ts
// client/src/net/submitTask.ts
export async function submitTask(prompt: string, sessionId?: string): Promise<void>
// POST /api/task  { prompt, sessionId? }
```

**Files touched:**
- `client/src/net/submitTask.ts` — new file

### 6. Server task endpoint
New route `POST /api/task` that spawns or resumes a Claude Code process.

```
Body:  { prompt: string, sessionId?: string, cwd?: string }
Logic:
  if sessionId provided → claude --resume <sessionId> -p "<prompt>"
  else                  → claude -p "<prompt>" --cwd <cwd or process.cwd()>
Response: { ok: true }
```

The spawned process writes its JSONL to the standard transcript path.
`claudeWatcher` picks it up automatically — the new trainer walks in on its own.
No extra server-side plumbing needed beyond this endpoint.

**Files touched:**
- `server/src/routes/task.ts` — new file
- `server/src/index.ts` — register `app.route('/api/task', taskRoute)`

---

## Build order

1. **Tile + texture** — chalkboard in the map, visible prop (no interaction yet)
2. **NPC action field** — extend types, place marker NPC, wire `interact()` to `openTerminal`
3. **Store** — `terminalOpen`, `openTerminal`, `closeTerminal`
4. **TerminalPanel** — full Bill's PC UI with session list, history log, prompt input
5. **Client fetch helper** — `submitTask.ts`
6. **Server route** — `POST /api/task`, spawn/resume logic

---

## Key files summary

| File | Change |
|---|---|
| `client/src/lab/maps/types.ts` | Add `'chalkboard'` to TileKind; add `action?` to Npc |
| `client/src/lab/textures.ts` | Draw chalkboard tile |
| `client/src/lab/maps/oakLab.ts` | Place tile in ROWS + NPC marker |
| `client/src/lab/people.ts` | Add `'chalkboard'` CastId |
| `client/src/lab/LabRenderer.ts` | `interact()` action dispatch |
| `client/src/state/gameStore.ts` | `terminalOpen` state + actions |
| `client/src/ui/TerminalPanel.tsx` | New — Bill's PC terminal |
| `client/src/ui/overlay.css` | Terminal styles |
| `client/src/ui/Overlay.tsx` | Mount TerminalPanel |
| `client/src/net/submitTask.ts` | New — client fetch helper |
| `server/src/routes/task.ts` | New — spawn/resume endpoint |
| `server/src/index.ts` | Register /api/task route |

---

## How the full loop works

```
Player walks to chalkboard → presses Space
  → interact() sees action: 'terminal' → openTerminal()
    → TerminalPanel renders (Bill's PC overlay)
      → User picks target session or NEW AGENT, types task, hits Enter
        → submitTask() → POST /api/task
          → server: claude --resume <id> -p "..." OR claude -p "..."
            → claudeWatcher tails new JSONL automatically
              → trainer walks in / wakes up → Pokemon sent out in lab
```

---

## Verification

1. `npx tsc --noEmit` clean across all three workspaces
2. `npm start` — walk to chalkboard, press Space, terminal opens
3. Type a task targeting current session → `claude --resume` runs → Pikachu wakes up in lab
4. Type a task with no target → new agent spawns → new trainer walks into the lab
5. Press B/Escape → terminal closes, player movement resumes
6. `?nopixel` comparison — panel renders cleanly at both resolutions

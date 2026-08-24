# BUILDING.md — Ideas backlog

Feature ideas discussed and worth building. Organized by category.

✅ = shipped and on `main`  ⚠️ = shipped but has a known issue  🔲 = not yet built

---

## UI & Visual

### Polish
- 🔲 **Weather tied to activity** — rain when fetching web resources, lightning when a bash
  command errors, sunny when idle
- 🔲 **Day/night cycle** — lab dims at night based on real wall-clock time; NPCs go home
- 🔲 **Badge earn moment** — screen whites out like a real FRLG badge flash when a session
  crosses a badge threshold
- ✅ **Error state sprite** — Pokemon shows a "?" confusion bubble when a session hits a
  tool error. Duration controlled by `CONFUSION_MS` in `TrainerActor.ts`.
- 🔲 **Floating file name** — billboard above Pikachu/Charizard showing the file currently
  being read or edited (already in dialogue box, could float live in 3D)
- 🔲 **Different maps** — Pokemon Center for idle sessions, cave map for heavy bash work.
  `labMap.ts` is ASCII-authored so swapping is low-cost

### Camera & Perspective
- ✅ **Perspective modes (F5)** — Cycles the camera the way Minecraft does,
  so the city can be watched from inside it as well as from above. Four modes, one cycle
  key plus direct picks. Lives in `LabRenderer.updateFollowCamera`, with the mode itself
  on `live.viewMode` so the overlay can flash its name:

  | Key | Mode | What it is |
  |---|---|---|
  | `1` | First person | Camera at the trainer's eye line, looking along their facing. The player billboard is hidden; drag and `Q`/`E` steer the look, and `WASD` is relative to it. |
  | `2` | Third person (behind) | Over-the-shoulder chase camera a few tiles back. The "playing it" view. |
  | `3` | Third person (front) | The same rig swung 180°, looking back at the trainer's face — the one you flip to for a screenshot. |
  | `4` | Free orbit | Today's camera: orbits the middle of the map, `F` toggles whether it tracks the trainer. |
  | `F5` | Cycle | Steps orbit → behind → front → first and wraps, exactly like Minecraft's F5. |

  ⚠️ **Known issue: the camera clips through geometry**

  **The close modes have no collision.** Walk under the Bell Tower's eaves, into the
  Burned Tower's yard, or up against any building's north face and the camera arm passes
  straight through the roof, the wall or a tree.

  The fix, when someone picks it up:
  - March a ray from the trainer's eye out along the arm toward the wanted camera
    position, sampling per tile. `tileAt` / `isWalkable` in `labMap.ts` make this cheap —
    it is a grid walk, not a physics query, and it needs no three.js raycaster.
  - Stop at the first solid tile whose height reaches the ray's altitude at that point
    (a bush at 0.8 should not shove the camera in; a roof at 3.4 should), then place the
    camera slightly in front of the hit.
  - Ease the recovery outward, not inward: snapping in is invisible, snapping back out is
    what reads as a glitch.

### Layout & Scenery
- 🔲 **Multi-lab overflow** — when sessions exceed lab capacity, open a second map connected
  by a route
- 🔲 **Seasonal or themed lab skins** — keep the tile grammar, swap the palette (night lab,
  snowy lab, etc.)

---

## Observability / Richer Data

- 🔲 **Move history panel** — walk up to a Pokemon, press Space, see its last N tool calls
  scrolled as a battle log
- 🔲 **Live diff panel** — when Charizard is editing, a side panel renders the actual file
  diff in real time
- 🔲 **Session timeline** — scrollable per-trainer history of tool calls over time, shown
  as a graph or log strip
- 🔲 **Tool call counter overlay** — small HUD element per trainer showing badge progress
  and total tool calls without needing to walk up

---

## Functional: Claude Code Wrapper

The app started read-only (observing Claude Code sessions). It now also controls them.

### Shipped ✅

- ✅ **Oak's Research Board** — chalkboard easel prop at tile [4, 7] in Oak's lab. Walk up
  and press Space to open a multi-tab workspace control panel. See below.

- ✅ **Multi-tab workspace panel** (`client/src/ui/Chalkboard.tsx`) — the board opens a
  960px overlay with:
  - **Tab bar** — up to N tabs, each an independent project directory. `[+]` clones the
    current tab's CWD. Tabs persist in `localStorage['pokelab-tabs']`.
  - **File browser (left)** — fetches `GET /api/fs?path=…` live. Click directories to
    navigate, `← UP` to go to parent. Only serves paths under `$HOME`.
  - **Live log (right)** — stdout from Oak's agent streams in line by line. Scroll fades,
    auto-scroll-near-bottom, styled WebKit scrollbar.
  - **Breadcrumb** — clickable path segments above the task input.
  - **Task input** — `POST /api/orchestrate` with `cwd` from the active tab. `■ STOP`
    kills the process via `POST /api/orchestrate/:runId/stop`.

- ✅ **Server orchestrator** (`server/src/orchestrator/agentOrchestrator.ts`) — spawns
  `claude -p "task" --verbose` in the configured directory. Streams stdout line-by-line
  over WebSocket as `runProgress` messages. Hard cap of 3 agents in team mode.
  Single-agent is the default (safe, uses existing Claude Code subscription).

- ✅ **Filesystem route** (`server/src/routes/fs.ts`) — `GET /api/fs?path=…` returns
  directory listings. `GET /api/fs/root` returns the server's `process.cwd()` for the
  initial tab default. Safety: rejects paths outside `$HOME` with 403.

- ✅ **Session registry fix** — switched from `claude agents --json` (unreliable) to
  `lsof -a -d cwd -c claude` for authoritative process detection. Added 16s reconciliation
  grace period so a single bad poll can't evict the champion. Added 5s stability gate in
  `LabRenderer.setAgents()` so transient slash-command subprocesses never materialise as
  trainers.

### Behaviour notes

**When you have an active session open (like right now):**
Oak's agent spawns as a second NPC trainer. Your session stays champion (oldest process wins).

**When you just boot the app with no active session:**
Oak's agent becomes the champion — it's the only trainer in the lab and fields Ash's full
team. This is the "autonomous worker" mode.

**Which directory does Oak work in?**
Whatever the active tab's CWD is set to. Defaults to the server's `process.cwd()`
(`/Users/anayshah/Documents/PokemonAgents`) on first load. Navigate the file browser to
point a tab at your actual project before giving Oak a task.

### Still to build 🔲

- 🔲 **Walk-toward animation** — when an inter-agent dialogue message arrives, the receiving
  Pokemon walks toward the sender before the speech bubble appears. The bubble system is
  wired (`SPEECH_MS`, `showSpeech(activity)` in `TrainerActor`); only the walk-toward
  trigger is missing.
- 🔲 **PC storage panel** — completed task artifacts land in a panel accessible from Oak's
  PC. The PC sprite is already in the lab at row 1.
- 🔲 **Tab label editing** — double-click a tab label to rename it inline.
- 🔲 **Run history per tab** — keep the last N runs in each tab, browsable with prev/next.

---

## Functional: Agent Teams & Pokemon Communication

The big vision. Pokemon don't just represent work happening — they actively collaborate.

### Core idea
- Design a **party of up to 6 agents**, each with a defined role matching the existing
  Pokemon roster (researcher, editor, tester, planner, git, reviewer)
- Agents run in parallel and message each other through a server relay
- Inter-agent messages appear as **speech bubbles** — Pikachu walks to Charizard and
  says "Found the relevant files, here's the context"
- Completed artifacts land in **Oak's PC** (already a visual in the lab)

### Pokemon role mapping
| Pokemon | Agent role |
|---|---|
| Pikachu | Researcher — reads files, greps, maps the codebase |
| Charizard | Editor — writes and modifies code |
| Blastoise | Tester — runs commands, validates output |
| Venusaur | Web agent — fetches docs, searches for answers |
| Gengar | Git agent — commits, branches, PRs |
| Lapras | Planner — breaks tasks into subtasks, coordinates the team |
| Squirtle | Orchestrator — spawns and delegates to the others |

### Status

- ✅ **Speech bubbles** — `getSpeechTexture()` in `sprites.ts`, `showSpeech(activity)` in
  `TrainerActor.ts`. Triggered by `runProgress` WebSocket messages routed through
  `LabScene.tsx` → `LabRenderer.showSpeechForRole(activity)`. Duration: `SPEECH_MS` = 6s.
- ✅ **Team mode orchestrator** — `agentOrchestrator.startTeam()` spawns a planner + up to
  `MAX_AGENTS` (3) specialist `claude -p` processes. Opt-in via `POST /api/orchestrate`
  with `{ mode: "team", agentCount: 2 }`. Default is single-agent.
- 🔲 **Walk-toward animation** — Pokemon walks to another's station before bubble appears.
  `showSpeech()` exists; needs a `walkToward(targetActivity)` method in `TrainerActor`.
- 🔲 **Inter-agent message relay** — agents messaging each other through the server.
  Currently dialogue events only fire when the orchestrator emits them server-side, not
  when the `claude -p` processes themselves communicate.

### Architecture: Anthropic SDK vs Claude Code processes

Two ways to power the agents. We chose **Claude Code processes** (Option B).

#### Option A: Anthropic SDK (`@anthropic-ai/sdk`)
The server calls Claude's API directly with `client.messages.create()`.

**When to pivot to this:** Per-agent model selection, sandboxed tool sets, or deploying
for users without Claude Code. The SDK orchestrator was built once — see git history
(commit `cbb9d34`, branch `main`) — and can be restored.

**Cons:** Usage-based cost (~$0.05–$0.30/run on Sonnet), requires `ANTHROPIC_API_KEY`,
no access to Claude Code's built-in tools.

#### Option B: Claude Code processes (current)
`claude -p "task" --verbose` as child processes. Runs under the user's existing
subscription. Hooks fire automatically, streaming every tool call into the lab.

**Cons:** Less control over system prompts/tool sets; depends on `claude` CLI being
installed.

### Architecture sketch
```
Oak's Research Board (tab with cwd=/my/project)
  -> task input -> POST /api/orchestrate { task, cwd }
    -> agentOrchestrator.startSingle(task, cwd)
      -> spawn: claude -p "task" --verbose (in /my/project)
        -> hooks fire -> AgentStateManager -> new trainer in lab
        -> stdout lines -> runProgress WS messages -> tab's live log
        -> speech bubble on target Pokemon when dialogue arrives
```

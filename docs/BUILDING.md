# BUILDING.md — Ideas backlog

Feature ideas discussed and worth building. Organized by category.

---

## UI & Visual

### Polish
- **Weather tied to activity** — rain when fetching web resources, lightning when a bash
  command errors, sunny when idle
- **Day/night cycle** — lab dims at night based on real wall-clock time; NPCs go home
- **Badge earn moment** — screen whites out like a real FRLG badge flash when a session
  crosses a badge threshold
- **Error state sprite** — Pokemon shows a confusion/question-mark animation when a
  session hits a tool error
- **Floating file name** — billboard above Pikachu/Charizard showing the file currently
  being read or edited (already in dialogue, could float live)
- **Different maps** — Pokemon Center for idle sessions, cave map for heavy bash work.
  `labMap.ts` is ASCII-authored so swapping is low-cost

### Camera & Perspective
- **Perspective modes (F5)** — ✅ **SHIPPED.** Cycles the camera the way Minecraft does,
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

  How it ended up working:
  - Movement input was already camera-relative (`updatePlayer` rotates `WASD` by
    `camRig.yaw`), so the follow modes needed no input changes — only camera placement.
  - The front view swings the arm 180°, and **every** billboard on the map picks its
    frame from a half-turned yaw (`frameYaw()`), or the whole town would show its back
    to a camera pointed at its face.
  - First person hides `this.player.group`, or the billboard fills the screen.
  - The close modes keep their own arm length (`camRig.follow`, 2.6–12) separate from the
    orbit's, and the wheel drives whichever is in use.
  - The follow modes read the trainer's drawn position directly rather than the orbit's
    eased target: at this range any easing reads as the camera lagging the sprite.

  #### ⚠️ Known issue: the camera clips through geometry

  **The close modes have no collision.** Walk under the Bell Tower's eaves, into the
  Burned Tower's yard, or up against any building's north face and the camera arm passes
  straight through the roof, the wall or a tree — you end up looking at the inside of a
  box, or at the ground through a floor. First person is mostly fine (the eye is inside
  the trainer's own tile, which is walkable by definition); it is the behind and front
  views that break, and worst against the tall stuff, because a 5-unit arm at a low pitch
  reaches two or three tiles back.

  The fix, when someone picks it up:
  - March a ray from the trainer's eye out along the arm toward the wanted camera
    position, sampling per tile. `tileAt` / `isWalkable` in `labMap.ts` make this cheap —
    it is a grid walk, not a physics query, and it needs no three.js raycaster.
  - Stop at the first solid tile whose height reaches the ray's altitude at that point
    (a bush at 0.8 should not shove the camera in; a roof at 3.4 should), then place the
    camera slightly in front of the hit.
  - Ease the recovery outward, not inward: snapping in is invisible, snapping back out is
    what reads as a glitch.
  - The map edge wants the same treatment — the arm can currently swing out past the
    forest border and frame open background.

  Worth having later: a small FOV bump while moving, and a head-bob in first person
  driven by the existing `playerWalkDistance` counter.

### Layout & Scenery
- **Multi-lab overflow** — when sessions exceed lab capacity, open a second map connected
  by a route
- **Seasonal or themed lab skins** — keep the tile grammar, swap the palette (night lab,
  snowy lab, etc.)

---

## Observability / Richer Data

- **Move history panel** — walk up to a Pokemon, press Space, see its last N tool calls
  scrolled as a battle log
- **Live diff panel** — when Charizard is editing, a side panel renders the actual file
  diff in real time
- **Session timeline** — scrollable per-trainer history of tool calls over time, shown
  as a graph or log strip
- **Tool call counter overlay** — small HUD element per trainer showing badge progress
  and total tool calls without needing to walk up

---

## Functional: Claude Code Wrapper

The app is currently read-only (it observes Claude Code sessions). To make it a
controller:

- **Task assignment UI** — walk up to Prof. Oak, press Space, type a task; it gets
  routed to a selected session or a new agent
- **stdin pipe to existing sessions** — `claude --resume [session-id]` accepts input;
  quick hack to drive a running session from the UI
- **Programmatic agent spawning** — server uses the Anthropic SDK / `claude_agent_sdk`
  to create agents on demand; Pokemon in the lab represent agents you launched, not
  just sessions you observed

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

### Architecture sketch
```
UI ("build feature X" prompt)
  -> server orchestrator endpoint
    -> spawns N agents via Anthropic SDK
    -> agents message each other through server relay
    -> server pushes dialogue + state over existing WebSocket
      -> Pokemon act it out in the lab (walk-toward + speech bubble)
      -> artifacts stored in PC storage panel
```

The existing `AgentStateManager` + WebSocket pipeline is already the right shape —
feed it agent messages you created rather than sessions you observed.

### Suggested build order
1. Anthropic SDK orchestrator on the server (one endpoint: accepts task, spawns agents)
2. Server relay for agent-to-agent messages
3. Walk-toward + speech bubble animation in the client
4. "Assign task" UI — text field accessible from Prof. Oak's dialogue
5. PC storage panel for completed artifacts

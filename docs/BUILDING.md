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

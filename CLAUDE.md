# CLAUDE.md

Guidance for Claude Code when working in this repository.

> This file lives at the repo root because that is the only place Claude Code
> loads it from automatically. The deeper reference material is in `docs/`.

## What this is

**AgentShell** — a dashboard that draws live Claude Code sessions as trainers in a
3D Professor Oak's Lab, rendered in FireRed/LeafGreen pixel art.

The model, in one line: **a session is a trainer, and the work it does is the
Pokémon it sends out.**

Open a terminal and a trainer walks into the lab. When the session reads files,
its Pikachu wakes up at the bookshelves. When it runs a command, Blastoise works
the field-lab coils. Six Pokémon stand permanently at six stations; the ones
whose work is happening are awake, the rest doze with a Zzz, and one that just
had a tool call fail looks confused. Idle session, empty lab corner.

There are two places to watch from — Oak's lab and Ecruteak City — picked from
the switch at the top of the screen. It is **only** scenery: the same sessions,
the same party, the same rules, standing at whatever that map uses for a
bookshelf. Nothing may work in one map and not the other.

A map may add to *where* things stand without changing any of that. Ecruteak
tags places with a Pokémon **type** (`typeFurniture`), and a tagged type beats
the activity: Blastoise runs its commands in the fountain, the fire types at the
Burned Tower, Gengar at the Gym, the psychics at the Dance Theatre. Flight beats
element in turn, so Charizard is posted to the Bell Tower and flies it. Types
with nowhere obvious to be — electric, grass, normal — fall back to the activity
and turn up anywhere in town. Ecruteak also seats the primary session in the
middle of town (`championTile`) and lets flying types fly (`allowsFlight`): they
circle their landmark instead of standing at its wall. Oak's lab sets none of
the three, so it behaves exactly as it always did.

Each map casts its own people. Ecruteak posts a leader outside the Gym, two
different orders of tower clergy at the Bell and Burned Towers, a clerk outside
the MART and a nurse outside the CENTER — each on the street side of the door
they belong to, so walking up to a building is what introduces it. Johto's own
cast was never drawn in GBA style, so each one is FireRed's closest equivalent
*by role*; see `people.ts` for which sheet is standing in for whom.

The three public buildings are composed left-to-right rather than tiled: a
facade is one 16×16 grid repeated across the whole footprint, so the MART, the
CENTER and the GYM each give their middle two tiles a separate `*door` kind
carrying the entrance. Eight identical copies of a door is not a door.

**Oak's Research Board** is a chalkboard easel prop at tile [4, 7] in the lab.
Walk up and press Space to open a multi-tab workspace control panel: each tab
points at a project directory, has a live filesystem browser on the left, a
live stdout log on the right, and a task input at the bottom. Type a task and
hit GO — the server spawns `claude -p "task"` in that directory, and the hooks
pick up the session as a new trainer automatically. Tabs persist in localStorage.

See `docs/POKEDEX.md` for the full roster and `docs/CAST.md` for the humans.

## Commands

```bash
npm start                        # server (:4444) + client (:4445)
npm run dev:server               # server only
npm run dev:client               # client only
npx tsc --noEmit                 # typecheck all three workspaces
node scripts/fetch-sprites.mjs   # download sprites (required before first run)
npm run install:hooks            # register Claude Code hooks (optional, faster)
POKELAB_DEMO=1 npm start         # add synthetic sessions for development
```

Ports 4444 and 4445 are fixed. `?nopixel` on the client URL disables the
low-resolution render pass for comparison.

## Architecture

Three npm workspaces. **React owns the DOM overlay only; the 3D lab is plain
three.js.**

```
shared/   AgentState, tool→activity map, species tables, team rules, orchestrator types
server/   :4444  Hono + ws. Watches transcripts, receives hooks, polls liveness, spawns agents.
client/   :4445  Vite + React. LabRenderer owns the entire 3D scene.
```

Three independent sources feed one `AgentStateManager`, which emits deltas over
a WebSocket:

| Source | File | Role |
|---|---|---|
| Transcript watcher | `server/src/watchers/claudeWatcher.ts` | Baseline. Tails `~/.claude*/projects/**/*.jsonl`. Works with zero setup. |
| Hook endpoint | `server/src/routes/hooks.ts` | Low latency. `POST /hooks/claude`. Deduped against the watcher by `tool_use_id`. |
| Session registry | `server/src/watchers/sessionRegistry.ts` | Authoritative liveness. Uses `lsof` to find live `claude` processes every 8s. |

`LabRenderer.setAgents()` is the **only** seam between React and the 3D scene.

A fourth data path handles **agent spawning**: `POST /api/orchestrate` on the
server spawns `claude -p "task"` child processes. Their hooks fire automatically,
feeding the same pipeline. Live stdout streams over WebSocket as `runProgress`
messages, displayed in the chalkboard panel.

### Key files

| File | Responsibility |
|---|---|
| `shared/src/team.ts` | Which Pokémon are out and which are awake. One rule, shared by the scene and the UI so they cannot disagree. |
| `shared/src/species.ts` | Activity→species tables, **each species' types**, trainer classes, badges |
| `shared/src/activity.ts` | Tool name → activity, plus the "moves" each Pokémon knows |
| `shared/src/orchestrator.ts` | Types for agent roles, run state, dialogue messages, and `RunProgressMessage` |
| `client/src/lab/maps/` | One `WorldMap` per place, each authored as ASCII rows plus a legend. `oakLab.ts` and `ecruteak.ts` today. Edit the rows and geometry, collision and stations all follow. |
| `client/src/lab/labMap.ts` | The **active** map and everything derived from it. Exports live bindings (`MAP_WIDTH`, `TILES`, …) that `setActiveMap` reassigns, so consumers stay ignorant of there being more than one place. |
| `client/src/lab/stations.ts` | Derives station tiles from the active map; resolves activity-vs-type placement; allocates slots so nothing overlaps; computes the landmark a flying type circles. `resetStations()` on a map change. |
| `client/src/lab/TrainerActor.ts` | A session as a trainer: its party, their walking, sleeping, wandering and — for flying types — circling. Also owns speech bubble logic. |
| `client/src/lab/LabRenderer.ts` | Scene, camera rig, input, render loop, board light pulse |
| `client/src/lab/overworldSprites.ts` | Sprite-sheet frame tables and camera-relative facing |
| `client/src/lab/pixelPass.ts` | The 320px render target that makes it look GBA-era |
| `client/src/lab/textures.ts` | Oak's lab tile art (including chalkboard easel), plus the grid→texture machinery every map uses |
| `client/src/lab/texturesEcruteak.ts` | Ecruteak's tile art, against its own autumn palette |
| `client/src/lab/leaves.ts` | Weather, for maps that have a sky. Gusts of falling leaves; pure scenery, declared per map by `falling` |
| `client/src/lab/people.ts` | The human cast: which FireRed sheet each named role wears |
| `client/src/ui/MapSwitch.tsx` | The map picker. Scenery only — it changes nothing about what is observed. |
| `client/src/ui/Chalkboard.tsx` | Oak's Research Board overlay: tabs, file browser, live log, task input |
| `client/src/state/gameStore.ts` | All React-side state including `WorkspaceTab[]` and localStorage persistence |
| `server/src/orchestrator/agentOrchestrator.ts` | Spawns `claude -p` processes, streams stdout, tracks runs |
| `server/src/routes/orchestrate.ts` | `POST /api/orchestrate` — single-agent default, team mode opt-in (max 3), stop endpoints |
| `server/src/routes/fs.ts` | `GET /api/fs?path=…` — directory listing for the file browser, scoped to `$HOME` |

## Tuning constants

Most behaviour is one named constant. Current values:

| Constant | Value | File |
|---|---|---|
| `LINGER_MS` | 45s | `shared/src/team.ts` — how long a Pokémon stays awake |
| `IDLE_AFTER_MS` | 45s | `agentStateManager.ts` — deliberately matches `LINGER_MS` |
| `STALE_AFTER_MS` | 20min | fallback despawn, only for sessions with no hooks |
| `RECONCILE_GRACE_MS` | 16s | `agentStateManager.ts` — sessions seen within this window survive a bad lsof poll |
| `HELPER_TTL_MS` | 10min | subagent expiry, see `docs/GOTCHAS.md` |
| `BADGE_THRESHOLDS` | 10/25/50/75/120/175/250/350 | tool calls per badge |
| `MON_SPEED` / `MON_STROLL_SPEED` | 3.4 / 1.5 | tiles per second |
| `BASE_HEIGHT` | 320 | internal render height in pixels |
| `CONFUSION_MS` | 5s | `TrainerActor.ts` — how long the "?" bubble shows after a failed tool call |
| `SPEECH_MS` | 6s | `TrainerActor.ts` — how long a speech bubble shows after an inter-agent message |
| `FLIGHT_SPEED` / `FLAP_RATE` | 3.0 / 7 | `TrainerActor.ts` — a flying type's lap pace and wingbeat |
| `ORBIT_CLEARANCE` / `ORBIT_HEIGHT` | 1.6 / 1.8 | `stations.ts` — how far outside and above a landmark it circles |
| `ORBIT_FRACTION` | 0.5 | `stations.ts` — how far up a tall landmark it cruises. Deliberately not the top: nine storeys up, Charizard is a speck |
| `waveEvery` / `waveSize` | 18s / 100 | `ecruteak.ts` — a gust of leaves, and how many are in it. Waves, not a drizzle: a constant fall reads as static |
| `MAX_LEAVES` | 320 | `leaves.ts` — hard ceiling on live leaves, whatever the gusts ask for |
| `MAX_AGENTS` | 3 | `agentOrchestrator.ts` — hard cap on concurrent agents per orchestrator run |
| `PUSH_FRACTION` / `BOW_FRACTION` | 0.55 / 1.0 | `sprites.ts` — **the** fix for sprites intersecting furniture; see below |
| `FURNITURE_CLEARANCE` | 0.34 | `labMap.ts` — how far a sprite is held off a solid tile, drawn position only |
| `FURNITURE_INSET` | 0.07 | `buildRoom.ts` — how far a solid tile's *exposed* faces pull in |
| `PLAYER_RADIUS` | 0.42 | `LabRenderer.ts` — collision half-width |

### Why sprites used to look half-buried in the furniture

A billboard is far wider than the tile it stands on — a Pokémon quad is 2.5
units across on a 1-unit tile — and it also leans back to meet the camera's
elevation, putting its head ~1.6 units behind its feet. Both push parts of the
quad into the furniture beside and behind it. **No amount of moving the sprite
along the floor fixes this**: the geometry genuinely intersects, so the first
attempt (nudging the standing position) was treating a symptom.

The fix is in the vertex shader in `sprites.ts`: `uPush` repays the backward
lean, and `uBow` curves the left and right edges toward the camera so they clear
the neighbouring tiles while the centre stays planted. Raise them and sprites
start showing through things genuinely in front of them, so they are tuned to
just over what the tallest station furniture needs.

### Why transient sessions (slash commands) used to glitch the champion

Claude Code slash commands like `/model` briefly spawn a subprocess in the same
CWD. The old `setAgents()` created a `TrainerActor` for every session immediately,
so the transient process triggered `claimHome()`, `recomputePrimary()`, and slot
churn — making the champion's Pokémon appear to swap for a second.

The fix in `LabRenderer.setAgents()`: a session only gets a `TrainerActor` if it
satisfies at least one of: `sessionOpen === true` (SessionStart hook fired), `toolCalls > 0`,
or `startedAt` is more than 5 seconds ago. Transient subprocesses never meet any
of these, so they stay invisible and cause no churn.

## MCP servers installed

The following MCP servers are configured globally (`~/.claude.json`):

| Server | Command | Purpose |
|---|---|---|
| `context7` | `npx -y @upstash/context7-mcp` | Live library docs — prevents hallucinated three.js / Hono / React APIs |
| `sequential-thinking` | `npx -y @modelcontextprotocol/server-sequential-thinking` | Structured reasoning for complex debugging and architecture decisions |
| `playwright` | `npx -y @playwright/mcp` | Browser automation — can screenshot `:4445` to verify rendering |

Use `context7` by appending `use context7` to any prompt that involves a library.

## Conventions

- TypeScript strict everywhere, no `any`. `npx tsc --noEmit` must be clean.
- 1 tile = 1 world unit = 16 texture pixels. Everything sits on the grid.
- All textures: `NearestFilter`, no mipmaps, `SRGBColorSpace`.
- Transcript parsing is optional-chained throughout. The JSONL format is
  internal to Claude Code and changes between releases; a shape we don't
  recognise must degrade to "present but idle", never throw.
- Never commit sprites. See the licensing note below.

## Sprites and licensing

**All sprites are Nintendo / Game Freak / Creatures IP**, fetched by
`scripts/fetch-sprites.mjs` into three **gitignored** directories:

| Directory | Source | Used for |
|---|---|---|
| `assets/pokemon/` | PokeAPI/sprites | FRLG battle sprites — UI panels only |
| `assets/overworld/` | pret/pokefirered | Character walk sheets, 16×32 |
| `assets/walkers/` | teobz/pkmn-hgss-animated-overworld-sprites | Pokémon walk sheets, 32×32 |

Only the lab tiles and UI icons are original art, generated at runtime from
character grids in `textures.ts` and `sprites.ts`.

Keep this local and personal. If this repo is ever published it ships with the
fetch script and no sprites.

## Before you change anything

Read **`docs/GOTCHAS.md`**. It records the failures that cost the most time —
several are non-obvious, and at least two will silently waste an hour if you
rediscover them the hard way.

The single most important one: **a backgrounded browser tab pauses
`requestAnimationFrame`.** Automated screenshots cannot verify animation,
movement or anything frame-driven. Ask the user to look instead of concluding
from a screenshot that motion is broken.

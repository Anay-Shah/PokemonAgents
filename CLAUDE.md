# CLAUDE.md

Guidance for Claude Code when working in this repository.

> This file lives at the repo root because that is the only place Claude Code
> loads it from automatically. The deeper reference material is in `docs/`.

## What this is

**PokéLab** — a dashboard that draws live Claude Code sessions as trainers in a
3D Professor Oak's Lab, rendered in FireRed/LeafGreen pixel art.

The model, in one line: **a session is a trainer, and the work it does is the
Pokémon it sends out.**

Open a terminal and a trainer walks into the lab. When the session reads files,
its Pikachu wakes up at the bookshelves. When it runs a command, Blastoise works
the field-lab coils. Six Pokémon stand permanently at six stations; the ones
whose work is happening are awake, the rest doze with a Zzz. Idle session, empty
lab corner.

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
shared/   AgentState, tool→activity map, species tables, team rules
server/   :4444  Hono + ws. Watches transcripts, receives hooks, polls liveness.
client/   :4445  Vite + React. LabRenderer owns the entire 3D scene.
```

Three independent sources feed one `AgentStateManager`, which emits deltas over
a WebSocket:

| Source | File | Role |
|---|---|---|
| Transcript watcher | `server/src/watchers/claudeWatcher.ts` | Baseline. Tails `~/.claude*/projects/**/*.jsonl`. Works with zero setup. |
| Hook endpoint | `server/src/routes/hooks.ts` | Low latency. `POST /hooks/claude`. Deduped against the watcher by `tool_use_id`. |
| Session registry | `server/src/watchers/sessionRegistry.ts` | Authoritative liveness. Polls `claude agents --json` every 8s. |

`LabRenderer.setAgents()` is the **only** seam between React and the 3D scene.

### Key files

| File | Responsibility |
|---|---|
| `shared/src/team.ts` | Which Pokémon are out and which are awake. One rule, shared by the scene and the UI so they cannot disagree. |
| `shared/src/species.ts` | Activity→species tables, trainer classes, badges |
| `shared/src/activity.ts` | Tool name → activity, plus the "moves" each Pokémon knows |
| `client/src/lab/labMap.ts` | The lab, authored as ASCII. Edit the rows and geometry, collision and stations all follow. |
| `client/src/lab/stations.ts` | Derives station tiles from the map; allocates them so nothing overlaps |
| `client/src/lab/TrainerActor.ts` | A session as a trainer: its party, their walking, sleeping and wandering |
| `client/src/lab/LabRenderer.ts` | Scene, camera rig, input, render loop |
| `client/src/lab/overworldSprites.ts` | Sprite-sheet frame tables and camera-relative facing |
| `client/src/lab/pixelPass.ts` | The 320px render target that makes it look GBA-era |

## Tuning constants

Most behaviour is one named constant. Current values:

| Constant | Value | File |
|---|---|---|
| `LINGER_MS` | 45s | `shared/src/team.ts` — how long a Pokémon stays awake |
| `IDLE_AFTER_MS` | 45s | `agentStateManager.ts` — deliberately matches `LINGER_MS` |
| `STALE_AFTER_MS` | 20min | fallback despawn, only for sessions with no hooks |
| `HELPER_TTL_MS` | 10min | subagent expiry, see `docs/GOTCHAS.md` |
| `BADGE_THRESHOLDS` | 10/25/50/75/120/175/250/350 | tool calls per badge |
| `MON_SPEED` / `MON_STROLL_SPEED` | 3.4 / 1.5 | tiles per second |
| `BASE_HEIGHT` | 320 | internal render height in pixels |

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

# AgentShell

A Pokémon FireRed/LeafGreen-themed dashboard for live Claude Code sessions.

**Every running session is a trainer. Every action it takes is a Pokémon.**

Open a terminal and a trainer walks into the lab and claims a spot. When that
session starts working it sends out the Pokémon for that kind of work, which
walks to the matching station — the bookshelves to read, the machine banks to
edit, the field-lab coils to run commands — and stays there until the work
changes, at which point it's recalled and the next one takes over. A session
that's idle has nothing out, so "who is actually working" is readable from
across the room.

You walk around as a separate observer and press <kbd>Space</kbd> next to any
trainer to ask what they're doing.

The **first session** the server sees is the CHAMPION, and fields Ash's team:

| Work | Champion | Everyone else |
|---|---|---|
| Reading | Pikachu | Alakazam / Kadabra / Mr. Mime |
| Editing | Charizard | Machop / Machoke / Machamp |
| Commands, tests | Blastoise | Charmander / Magmar / Ponyta |
| Web, network | Venusaur | Porygon / Magnemite / Magneton |
| Git | Gengar | Chansey / Starmie |
| Thinking | Lapras | Abra / Slowpoke / Drowzee |
| Calling a subagent | Squirtle | Eevee / Pidgey |

Other sessions draw from the themed pool for that activity, picked from their
session ID, so a given session always sends out the same Pokémon for the same
job. Trainers earn badges as they accumulate tool calls.

## Two places to watch from

The switch at the top picks between **Oak's lab** and **Ecruteak City**. It is
only scenery — the same sessions, the same party, the same rules, standing at
whatever that map uses for a bookshelf.

Ecruteak adds one thing on top: it tags its landmarks with a Pokémon **type**,
and a tagged type beats the activity. Blastoise and Lapras work in the fountain,
the fire types at the Burned Tower, Gengar at the Gym, the psychics at the Dance
Theatre, and Charizard flies laps of the Bell Tower. Types with nowhere obvious
to be — electric, grass, normal — stay with their work and turn up anywhere in
town. The CHAMPION holds the square in the middle and its party fans out across
the city from there.

The lab is real 3D geometry with real lighting and shadows, rendered through a
480×320 buffer and upscaled with nearest-neighbour filtering, so the result
reads as GBA-era pixel art rather than smooth 3D with a filter over it. The
characters are 2D sprites billboarded upright inside that world — the
Octopath Traveler / "HD-2D" approach.

Inspired by [Agent-Quest](https://github.com/FulAppiOS/Agent-Quest), which does
the same thing with a medieval village.

## Quick start

```bash
npm install
node scripts/fetch-sprites.mjs   # downloads the Pokémon sprites (see Assets)
npm start
```

Then open <http://localhost:4445>.

Nothing else is required: the server discovers every `~/.claude*` directory that
contains a `projects/` folder and tails the session transcripts inside it, so
sessions show up whether or not they were started before the dashboard.

### Session lifetime

A session that reports a `SessionStart` hook stays in the lab until it reports
`SessionEnd`, however long it sits quiet — going idle only changes what the
trainer is *doing*, it never removes them. Sessions discovered purely from
transcript files have no such signal, so for those alone a 20-minute silence is
treated as "gone".

### Optional: lower-latency hooks

```bash
npm run install:hooks     # add    (npm run uninstall:hooks to reverse)
```

This adds `http` hooks to `~/.claude/settings.json` pointing at the server, so
events arrive the instant a tool call finishes instead of on the next transcript
flush. It also gives subagents their own identity, which is what drives the Poké
Ball spawn animation. Your existing settings are merged, not replaced, and a
`.pokelab-backup` copy is written first.

### Demo mode

```bash
POKELAB_DEMO=1 npm start
```

Adds four synthetic sessions cycling a canned script, for developing the lab
without live agents. Real sessions still appear alongside them.

## Controls

| Input | Action |
|---|---|
| <kbd>WASD</kbd> / arrows | Walk the trainer |
| <kbd>Space</kbd> / <kbd>Enter</kbd> | Talk to the nearest character; advance dialogue |
| <kbd>Esc</kbd> | Close dialogue |
| Drag | Orbit the camera |
| Wheel | Zoom |
| <kbd>Q</kbd> / <kbd>E</kbd> | Spin the camera |
| <kbd>F</kbd> | Toggle follow-trainer vs. free camera |
| <kbd>F5</kbd> | Cycle the perspective: orbit → behind → front → first person |
| <kbd>1</kbd>–<kbd>4</kbd> | Jump straight to first / behind / front / free orbit |

The perspective modes work like Minecraft's F5. In first person the trainer is
hidden and you look along their heading; the two close modes keep their own zoom
range, so the wheel means something different there than it does in the orbit.

Append `?nopixel` to the URL to render at native resolution, for comparing
against the pixel pass.

## Architecture

Two processes, one shared type package.

```
shared/     AgentState, the tool → activity map, the species table
server/     :4444  Hono + ws. Tails ~/.claude*/projects/**/*.jsonl, plus a
                   hook endpoint. Emits AgentState deltas over WebSocket.
client/     :4445  Vite + React. React owns the DOM overlay only; the 3D lab
                   is plain three.js in LabRenderer.
```

Data flow:

```
~/.claude*/projects/**/*.jsonl ─┐
                                ├─→ AgentStateManager ─→ WebSocket ─→ browser
POST /hooks/claude ─────────────┘   (dedupes by tool_use_id)
```

### Notable pieces

| File | What it does |
|---|---|
| `server/src/watchers/claudeWatcher.ts` | Tails transcripts with per-file byte offsets; only replays the tail of recently-touched files on startup |
| `server/src/parse/sessionParser.ts` | Transcript line → tool events. Every field access is optional-chained: the format is internal to Claude Code and changes between releases |
| `server/src/state/agentStateManager.ts` | Roster, dedupe, evolution thresholds, idle/despawn sweep |
| `shared/src/species.ts` | Which Pokémon gets sent out for which work, what types it has, plus trainer classes and badges |
| `client/src/lab/TrainerActor.ts` | A session as a trainer: holds a spot, sends out and recalls Pokémon as the work changes, and flies the ones that can |
| `client/src/lab/maps/` | One map per place, each authored as ASCII rows plus a legend — `oakLab.ts` and `ecruteak.ts` today |
| `client/src/lab/labMap.ts` | The **active** map and everything derived from it. Exports live bindings so consumers stay ignorant of there being more than one place |
| `client/src/lab/stations.ts` | Derives station slots from the map by finding walkable tiles beside each piece of furniture, resolves activity-vs-type placement, then allocates them so two Pokémon never share a spot |
| `client/src/lab/textures.ts` | Every lab surface, drawn at runtime as 16×16 character grids in the FRLG palette. `texturesEcruteak.ts` does the same for the city |
| `client/src/lab/pixelPass.ts` | The low-resolution render target, posterise and grade |
| `client/src/lab/LabRenderer.ts` | Scene, camera rig, input, render loop |

### Why plain three.js and not React Three Fiber

The scene started on R3F and hit two problems that cost more than the library
was worth: a missing `extend(THREE)` made the reconciler throw mid-render, which
aborted the commit so geometry appeared but no effect in the tree ever ran; and
`<Canvas>`'s container measurement did not reliably fire on a cold load, leaving
an unsized canvas and a black page that fixed itself on the first window resize.

The scene is imperative and data-driven anyway — the server pushes state, actors
path around a grid, nothing about it is really declarative — so it now runs on
three.js directly with a loop we own. React still renders the entire overlay.
`LabRenderer.setAgents()` is the only seam between them.

## Assets and licensing

**All character and Pokémon sprites are Nintendo / Game Freak / Creatures
intellectual property.** `scripts/fetch-sprites.mjs` downloads only what this
app displays, into **gitignored** directories, from two sources:

- Pokémon battle sprites — [PokeAPI/sprites](https://github.com/PokeAPI/sprites),
  the real FireRed/LeafGreen front sprites. Used by the roster and trainer card.
- Character overworld sheets — [pret/pokefirered](https://github.com/pret/pokefirered),
  the FireRed decompilation, which ships the game graphics as PNGs.
- Pokémon walking sprites — [teobz/pkmn-hgss-animated-overworld-sprites](https://github.com/teobz/pkmn-hgss-animated-overworld-sprites),
  the HeartGold/SoulSilver follower sprites. FireRed has no walking Pokémon, so
  these come from the generation where your Pokémon follows you around. They
  arrive as animated PNGs and the fetch script decodes each one into a static
  16-frame sheet, so the client only ever handles a plain spritesheet.

None of it is committed or redistributed by this repo.

**Only the places themselves are original art.** Every tile — the lab's floor,
walls, bookcases and ball table in `client/src/lab/textures.ts`, and Ecruteak's
roofs, facades, towers and fountain in `texturesEcruteak.ts` — is generated at
runtime from character grids, along with the marker, alert and sleep icons in
`sprites.ts`. The people are not: they were hand-drawn approximations until the
real overworld sheets replaced them.

Keep this local and personal. If you ever publish the repo, it ships with the
fetch script and no sprites, and stays that way.

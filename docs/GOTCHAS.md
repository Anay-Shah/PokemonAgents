# Gotchas

Failures that cost real time on this project. Several are non-obvious and at
least two will silently waste an hour if rediscovered the hard way.

---

## A backgrounded tab pauses animation

**Read this one first.**

Browsers pause `requestAnimationFrame` in hidden or backgrounded tabs. An
automated browser tab is backgrounded, so:

- Screenshots show a **frozen frame**
- Positions read from a probe show characters barely moving
- A probe that waits on `requestAnimationFrame` **times out entirely**

This cost an hour of "diagnosing" movement that was working perfectly. Twice.

**You cannot verify animation, walking or anything frame-driven from an
automated screenshot.** Ask the user to look. Verify frame-independent logic
instead — facing maths, frame tables, store state — which is testable by
importing the module and asserting on it.

The renderer snaps everything to its post on `visibilitychange` so returning to
the tab shows a correct lab rather than replaying a walk.

---

## Claude Code hook events are not reliably paired

`SubagentStart` and `SubagentStop` do **not** match one to one. Observed in the
same session:

- **30 stops for 6 starts** — stops firing five times over
- **A subagent that completed and never sent a stop at all**

So counting is wrong in both directions. The fix is defensive on both sides:

1. Track helpers by **`agent_id` in a map**, not as a number, so duplicate and
   unknown stops are harmless no-ops.
2. Add a **10-minute TTL** (`HELPER_TTL_MS`) so a missing stop can't strand
   Squirtle on the ball table forever.

`Stop` (turn ended) is *not* a safe signal to clear helpers — async subagents
outlive the turn that launched them.

**Every hook is logged** with its event and `agent_id`. When a session doesn't
appear, checking whether the hook arrived at all is the first question, and it's
answerable in one look at the server output.

---

## Don't infer liveness from activity

The original design assumed "transcript stopped growing ⇒ session exited". That
is wrong in both directions: a session you left open looks dead, and a closed
terminal lingers until a timer expires.

**`claude agents --json` is the authoritative answer.** It lists every running
session with a PID, cwd, name and start time. The registry polls it every 8s and
uses it to prune exited sessions immediately and pin live ones open.

It also settled the CHAMPION: the title goes to the session with the earliest
real process start time, which is stable across server restarts.

Timers survive only as a fallback for sessions with no hooks at all.

> **Open question:** does `claude agents --json` also list *subagents*? Sessions
> report `kind: "interactive"`, which implies other kinds exist. If subagents
> appear there, the helper TTL above could be replaced with exact reconciliation.
> Needs a subagent running at the time to check.

---

## A session with no tool calls is still a session

The watcher originally created a trainer only on seeing a **tool call**. Open a
terminal, type "hi", and nothing appeared — the session was invisible.

Any transcript line now registers the session. Chat also counts as being alive:
`lastSeenAt` (any sign of life) is tracked separately from `lastEventAt` (last
actual tool call), so a session you're talking to never ages out but still shows
as idle rather than working.

---

## Why this is plain three.js and not React Three Fiber

The scene started on R3F and hit two problems that together cost more than the
library was worth:

1. **Missing `extend(THREE)`** — the reconciler threw on the first unregistered
   element, which **aborted the commit**. Geometry already created stayed on
   screen, but no effect in the tree ever ran. It looked like a renderer
   problem and was not one.
2. **`<Canvas>` container measurement never fired on cold load**, leaving a
   300×150 canvas and a black page that fixed itself on the first window
   resize.

Driving the root imperatively fixed the canvas but the frame loop wouldn't
start. The scene is imperative and data-driven anyway, so it now runs on
three.js directly with a loop we own. **Both R3F packages were removed.**

If you are debugging a black canvas: check `canvas.width`. If it's 300, nothing
ever configured it.

---

## Vite dev-server quirks

- **`?raw` is reserved** by Vite. A URL flag named `?raw` returns a 403 rather
  than reaching the app. The render-comparison flag is `?nopixel`.
- **F5 is a game key now**, and the handler calls `preventDefault()`, so the
  browser's own reload is suppressed while the canvas has focus. Anything that
  "presses F5 to refresh" — including automation — silently cycles the camera
  perspective instead. Reload with `location.reload()` or the toolbar button.
- **HMR can leave stale module instances.** Two copies of a module means two
  copies of its state, and probes then read a store the app isn't using. If
  something is inexplicably empty or frozen after edits, **hard reload before
  debugging further** — more than once the "bug" was a stale instance.
- **`labMap.ts` is the worst case of that.** Editing a map file re-executes
  `labMap.ts`, whose module body resets the active map to `DEFAULT_MAP_ID` —
  Oak's lab. `setActiveMap` is only called from a `LabScene` effect keyed on
  `mapId`, which does *not* re-run, so the renderer goes on drawing Ecruteak
  while every live binding (`TILES`, `MAP_WIDTH`, `activityFurniture()`) answers
  for the lab. The symptom is nonsense that looks like a placement bug: Pokémon
  posted to tiles that aren't walkable, `typeFurniture` empty, flight off. It
  cost real time here. **Reload the page after editing anything under `maps/`
  before believing what you see.**
- **`raw.githubusercontent.com` is unreachable from the Bash tool** here, but
  works from Node and PowerShell. The `api.github.com` host works everywhere.
  Fetch scripts must run through Node.

---

## Sprite sheet facts worth not rediscovering

- **pret/pokefirered** character sheets are **horizontal** strips of 16×32
  frames, 4-bit palette **with a `tRNS` chunk** — transparency decodes natively,
  no colour-keying needed.
- Sheets are **9 or 10 frames**. Never assume nine.
- **HGSS walker sheets are animated PNGs**, 32×32, four frames per direction.
  `scripts/fetch-sprites.mjs` decodes them at fetch time into one static
  16-frame sheet laid out `[down][up][left][right]`, so the client only ever
  handles a plain spritesheet and needs no GIF/APNG decoding.
- **Frame height carries relative scale.** HGSS follower frames are 32px tall
  like a trainer frame, with each creature drawn at its own size inside. Sharing
  the world height therefore reproduces the game's own proportions for free —
  Pikachu small, Blastoise large.

---

## Camera-relative facing is easy to get subtly wrong

Four-direction sprites plus a free-orbiting camera means the frame must be
chosen from the heading **relative to the camera**. Sign errors and 90° offsets
are the obvious failure, and they look plausible enough to miss.

There's a table-driven check for this: import `overworldSprites.ts` in the page
and assert `facingFor()` across several camera angles. Eight cases at three
angles catch every quadrant and mirror error. Do that rather than eyeballing it.

---

## A building's *top* is most of what you see of it, not its facade

The camera looks down at roughly 40°, so a two-unit wall shows only a sliver of
facade and a full tile of its top face. Two consequences, both of which cost a
round of "why does it still look wrong":

- **Roof the whole footprint bar the front row.** The MART and the CENTER were
  authored as two rows of roof over *three* rows of wall, so three fifths of
  each building was wall tiles seen from above — capped in plain plaster, which
  read as a tray of white pads with a roof sitting behind it. They are now four
  rows of roof over one row of facade, and the one wall row is capped in the
  roof's own material so it reads as the lower course over the entrance.
- **Never put an emblem on a roof top tile.** A tile texture is repeated across
  every tile of the footprint, so the CENTER's Poké Ball was drawn sixteen
  times. Anything on a top face has to be a pattern that tiles — bands and
  courses do, badges do not. If a building needs a mark, put it on the facade,
  where the tile is one of a kind (`martdoorl` carries the MART's disc).

The same reasoning is why a shopfront needs more than one wall kind at all: one
16×16 grid repeated eight times across a front is wallpaper, not a storefront.
Entrances that span two tiles — the CENTER's arch — need a **left and a right
half**, because half an arch drawn twice is two half arches.

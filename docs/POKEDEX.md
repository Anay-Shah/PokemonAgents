# PokéDex — who does what in the lab

Every Claude Code session is a trainer, and **the work it does is the Pokémon it
sends out.** Six stand permanently at their stations; a seventh is withdrawn
from the PC only when help is called for.

The rule is simple enough to read the whole room at a glance: **anything awake
is working, anything asleep is not.**

---

## The Champion's team

The **first session the server sees** — the oldest running terminal — becomes
the CHAMPION and fields Ash's team. That way the session you're most likely
watching is the one you'd recognise.

| Pokémon | Station | Wakes for | Moves |
|---|---|---|---|
| **PIKACHU** | Bookshelves, north wall | Reading files | READ, GREP, GLOB |
| **CHARIZARD** | Machine banks, side walls | Editing files | EDIT, WRITE, NOTEBOOK-EDIT |
| **BLASTOISE** | Field-lab coils, south annex | Shell commands, tests | BASH, POWERSHELL, TEST-RUN |
| **VENUSAUR** | Oak's PC, top-left | Web and network | WEB-SEARCH, WEB-FETCH, MCP-LINK |
| **GENGAR** | Storage box, north wall | Anything starting `git` or `gh` | GIT, COMMIT, STATUS-CHECK |
| **LAPRAS** | Open floor, centre | Planning, task lists, skills | PLAN, TASK-LIST, SKILL |
| **SQUIRTLE** | The Poké Ball table | Calling in subagents | CALL-AGENT, SQUAD-UP |

**Squirtle is the seventh.** A party is six, so Squirtle stays "in the PC" and is
only withdrawn while subagents are actually running — which makes help arriving
an event rather than another sleeping sprite. Named for the Squirtle Squad.

**Gengar is a special case.** Shell commands normally wake Blastoise, but if the
command starts with `git` or `gh` it's Gengar instead. Same tool, different
Pokémon, decided by what the command actually does.

---

## Everyone else

Other sessions draw from a themed pool per activity, picked from the session ID
— so a given terminal always sends out the same Pokémon for the same job.

| Work | Pool |
|---|---|
| Reading | Alakazam · Kadabra · Mr. Mime |
| Editing | Machop · Machoke · Machamp |
| Commands | Charmander · Magmar · Ponyta |
| Web | Porygon · Magnemite · Magneton |
| Git | Chansey · Starmie |
| Thinking | Abra · Slowpoke · Drowzee |
| Subagents | Eevee · Pidgey |

The *role* stays readable across the whole lab, while Ash's team marks out which
trainer is the Champion.

---

## What they do all day

**Awake** — potters about within two tiles of its station every 0.9–3.2 seconds,
ambling at 1.5 tiles/sec with a shallow walk bob. Marching across the lab to
reach a station is brisker at 3.4 tiles/sec. Motion means work: anything moving
is doing something.

**Asleep** — 45 seconds after its kind of work stops, it walks back to its post,
dims slightly, breathes slowly, and a Zzz drifts overhead.

**Walking** — real HeartGold/SoulSilver follower sprites, four directions, four
frames each. They face the way they're actually going, resolved relative to the
camera, so a Pokémon walking away from you shows its back however the camera is
rotated.

---

## Talking to them

Walk up and press **Space**. Each one answers for itself.

Awake:

> **PIKACHU** is researching!
> It's working on labMap.ts right now.
> It just used READ on stations.ts!
> PIKACHU's moves are READ, GREP and GLOB.
> It belongs to the CHAMPION, working on PokemonAgents.

Asleep:

> **GENGAR** is fast asleep at its post… Zzz…
> It isn't needed right now, so it's taking a nap.
> GENGAR's moves are GIT, COMMIT and STATUS-CHECK.
> It belongs to the CHAMPION, working on PokemonAgents.

The moves are the real tool names — they happen to read perfectly as Pokémon
moves in caps, so it's flavour and documentation at once.

---

## Trainer progression

Trainers earn **badges**, not evolutions — Pokémon come and go, so progression
belongs to the trainer.

Badges at **10, 25, 50, 75, 120, 175, 250 and 350** tool calls. The bar under
each roster row fills toward the next one, and earning one flashes the row.

---

## Where the rules live

| Question | File |
|---|---|
| Which tool means which activity | `shared/src/activity.ts` |
| Which Pokémon for which activity | `shared/src/species.ts` |
| Who's out and who's awake | `shared/src/team.ts` |
| Which station each activity uses | `client/src/lab/stations.ts` |

Station positions are **derived from the lab map**, not hard-coded: for each
piece of furniture, the walkable tiles beside it become its station. Move the
bookshelves in `labMap.ts` and Pikachu follows them.

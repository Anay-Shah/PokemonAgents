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

| Pokémon | Types | In Oak's lab | In Ecruteak | Wakes for | Moves |
|---|---|---|---|---|---|
| **PIKACHU** | electric | Bookshelves, north wall | The noticeboards | Reading files | READ, GREP, GLOB |
| **CHARIZARD** | fire · flying | Machine banks, side walls | **Circling the Bell Tower** | Editing files | EDIT, WRITE, NOTEBOOK-EDIT |
| **BLASTOISE** | water | Field-lab coils, south annex | **In the fountain** | Shell commands, tests | BASH, POWERSHELL, TEST-RUN |
| **VENUSAUR** | grass · poison | Oak's PC, top-left | The Bell Tower gate | Web and network | WEB-SEARCH, WEB-FETCH, MCP-LINK |
| **GENGAR** | ghost · poison | Storage box, north wall | **The GYM** | Anything starting `git` or `gh` | GIT, COMMIT, STATUS-CHECK |
| **LAPRAS** | water · ice | Open floor, centre | **In the fountain** | Planning, task lists, skills | PLAN, TASK-LIST, SKILL |
| **SQUIRTLE** | water | The Poké Ball table | **In the fountain** | Calling in subagents | CALL-AGENT, SQUAD-UP |

The bold entries are the ones placed by **type** rather than by work — see below.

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

## Where they stand depends on the place

In Oak's lab, **the work decides the station** and nothing else does. It is one
room; a Blastoise at the bookshelves is no odder than a Blastoise anywhere else.

Ecruteak is a city with real places in it, so it tags landmarks with a Pokémon
**type**, and a tagged type beats the activity. Whatever command Blastoise is
running, it runs it in the fountain.

| Landmark | Draws | Who that is |
|---|---|---|
| The fountain | water · ice | Blastoise, Lapras, Squirtle, Starmie, Slowpoke |
| The Burned Tower | fire | Charmander, Magmar, Ponyta |
| ECRUTEAK GYM | ghost · fighting | Gengar, and the Machop line |
| The DANCE THEATRE | psychic | Alakazam, Kadabra, Abra, Drowzee, Mr. Mime |
| The BELL TOWER | flying | Charizard, Pidgey |

**Electric, grass, normal and steel are deliberately untagged.** Pikachu and
Venusaur have nowhere in particular to be, so they stay with their work and can
turn up anywhere in town — which is what keeps the original rule visible.

**Flight beats element.** Charizard is a fire type first, but it can fly, and a
flying type can only circle the landmark it was posted to — so it is sent to the
Bell Tower rather than left at the Burned Tower's wall.

**The CHAMPION holds the middle.** In Ecruteak the primary session stands on the
open square at the centre of town and its party fans out from there, so the
session you are most likely watching is in the middle of the picture.

---

## Flying

There is no flying sprite sheet — every HGSS overworld sheet is a walk cycle. A
flying type flies by being lifted off the ground, circling its landmark instead
of standing at its wall, and running that same walk cycle at 7 frames a second
as wingbeats. Its shadow stays on the ground and shrinks, which is what actually
sells the height.

The orbit is derived, not authored: the centre is the landmark's own footprint,
the radius clears its widest part, and the cruising height is **two-thirds of
its full height** — not the top, because nine storeys up Charizard is a speck
unless the camera pulls right out. On the Bell Tower that puts it level with the
second tier.

Asleep, it glides home and lands at its post: a dozing Pokémon should be
somewhere you can walk up to. And since the proximity check is flat, you can
still talk to one while it is overhead.

Flight is per-map (`allowsFlight`). Oak's lab leaves it off — it is one room
with a ceiling, and a Charizard doing laps of the machines would read as a bug.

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
| Which Pokémon for which activity, and its types | `shared/src/species.ts` |
| Who's out and who's awake | `shared/src/team.ts` |
| Which furniture an activity uses | `activityFurniture` in `client/src/lab/maps/*.ts` |
| Which furniture a *type* is drawn to | `typeFurniture` in the same file |
| Where the CHAMPION stands, and whether anything flies | `championTile` / `allowsFlight`, same file |
| How all of that resolves into a spot to stand | `client/src/lab/stations.ts` |

Station positions are **derived from the map**, not hard-coded: for each piece
of furniture, the walkable tiles beside it become its station. Move the
bookshelves in `maps/oakLab.ts` and Pikachu follows them; move the fountain in
`maps/ecruteak.ts` and Blastoise follows that.

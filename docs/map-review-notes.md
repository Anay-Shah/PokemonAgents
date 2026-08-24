# Map Layout Review Notes

Files reviewed: `client/src/lab/maps/oakLab.ts`, `ecruteak.ts`, `types.ts`, `index.ts`

---

## Oak's Lab (`oakLab.ts`)

**Structure:** 32×24 tile grid, ASCII-authored. Interior room with north wall furniture, two machine banks, ball table, partition, and south annex. 4 NPCs (Oak, 2 Aides, Daisy).

**Issues found:**

- `activityFurniture` is missing `thinking`. Lapras has no station in this map — the key is simply absent, so stations.ts will find no tiles to place it at. Ecruteak has `thinking: ['theatre']`; Oak's lab needs an equivalent (desk or monitor are thematically close).
- NPC `line` is a single string. The Textbox already handles `string[]` for paging, but the Npc interface never exposes it. Oak's current line is one sentence; there's no way to give him a two-page intro without restructuring the interface.
- 12 `homeTiles` defined — beyond 12 simultaneous sessions, overflow behavior is unspecified (BUILDING.md tracks this as "multi-lab overflow").

---

## Ecruteak City (`ecruteak.ts`)

**Structure:** 44×40 tile grid, exterior map. Forest border, three wide streets, six building blocks, the Bell Tower (4 tiers, up to 16.5 units), Burned Tower, fountain square, torii at south exit. 7 NPCs.

**Issues found:**

- `activityFurniture.idle` includes `'water'`, but `water` is not in the `walkable` array. stations.ts derives slots from tile positions — if slots on non-walkable tiles aren't filtered out, idle Pokemon get assigned to tiles inside the fountain pool where no character can stand. Needs audit against `stations.ts` slot allocation logic.
- `activityFurniture.reading` uses only `['sign']`. There are roughly 4–5 sign tiles on the whole map. Multiple simultaneous readers would contend for very few slots. Compare: Oak's lab has a full bookshelf bank spanning most of the north wall.
- Two NPCs use `cast: 'daisy'` for roles that should be distinct (Kimono Girl, Dancer). These are placeholders noted in CAST.md — when Johto-style sheets are sourced, they should get their own CastIds.
- `typeFurniture.bash` sends non-typed Pokemon to `['tower', 'gym', 'gymdoor']` while `typeFurniture` independently routes fire → tower and ghost/fighting → gym. The overlap is handled correctly (type overrides activity), but it means a non-fire, non-ghost bash Pokemon could land at the gym or tower on activity alone, which reads oddly in the city context.

---

## `types.ts`

- The `Npc` interface has `line: string` (singular). The Textbox component accepts `lines: string[]` — the interface should be extended to support arrays.
- `TileKind` will need `'chalkboard'` added for the TalkingWithOak feature (see `docs/TalkingWithOak.md`).
- `WorldMap.activityFurniture` is `Partial<Record<Activity, TileKind[]>>` — the partial is correct, but nothing currently validates that a given map covers all active activities. A dev-time warning when a used activity has no furniture would surface the Oak's lab `thinking` gap automatically.

---

## `index.ts`

- `MapId = 'oak-lab' | 'ecruteak'` is a manually maintained literal union. Every new map requires two edits: adding to `MAPS` and updating `MapId`. Should be derived: `type MapId = (typeof MAPS)[number]['id']`.
- `mapById()` silently returns `OAK_LAB` on an unknown id. A `console.warn` in dev would catch stale ids from e.g. localStorage.

---

## Summary table

| Finding | Map | Severity | Task # |
|---|---|---|---|
| `thinking` missing from activityFurniture | Oak's Lab | High — Lapras has no station | #1 |
| `MapId` type manually maintained | index.ts | Medium — friction adding maps | #2 |
| `Npc.line` single-string only | both | Medium — limits NPC depth | #3 |
| `idle` references non-walkable `water` | Ecruteak | Medium — potential bad slots | #4 |
| `daisy` cast used for two distinct roles | Ecruteak | Low — cosmetic placeholder | #5 |
| `chalkboard` TileKind needed | types.ts | Blocker for TalkingWithOak | #6 |

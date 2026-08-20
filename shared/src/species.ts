import type { Activity } from './types.js';

/**
 * What gets sent out for a given piece of work.
 *
 * Species reflects the *activity*, not the session, so the lab is readable at a
 * glance: you can tell what every trainer is doing from across the room without
 * clicking anything.
 *
 * The primary session - the first one the server sees - fields Ash's team, so
 * the session you are most likely watching is instantly recognisable. Every
 * other session draws from a themed pool, picked deterministically from its id
 * so a given session always sends out the same Pokemon for the same job.
 */

/**
 * Elemental typing, in the Kanto sense - only the types this roster actually
 * uses are listed.
 *
 * It is here rather than on the client because it is part of what a species
 * *is*, and because a map can then say "water types belong at the fountain"
 * without either side inventing its own table of who is what.
 */
export type PokemonType =
  | 'normal'
  | 'fire'
  | 'water'
  | 'grass'
  | 'electric'
  | 'ice'
  | 'fighting'
  | 'poison'
  | 'ground'
  | 'flying'
  | 'psychic'
  | 'ghost'
  | 'steel';

export interface SpeciesEntry {
  /** National Dex number - also the sprite filename. */
  dex: number;
  name: string;
  /** Primary type first. A map matches them in that order. */
  types: PokemonType[];
}

const mon = (dex: number, name: string, types: PokemonType[]): SpeciesEntry => ({
  dex,
  name,
  types,
});

/** The primary session's team. */
const ASH_TEAM: Partial<Record<Activity, SpeciesEntry>> = {
  reading: mon(25, 'PIKACHU', ['electric']),
  editing: mon(6, 'CHARIZARD', ['fire', 'flying']),
  bash: mon(9, 'BLASTOISE', ['water']),
  web: mon(3, 'VENUSAUR', ['grass', 'poison']),
  git: mon(94, 'GENGAR', ['ghost', 'poison']),
  thinking: mon(131, 'LAPRAS', ['water', 'ice']),
  // Ash's Squirtle, of Squirtle Squad fame - fitting for calling in help.
  spawning: mon(7, 'SQUIRTLE', ['water']),
};

/** Everyone else. Themed to the work, varied so several readers don't match. */
const ACTIVITY_POOLS: Partial<Record<Activity, SpeciesEntry[]>> = {
  reading: [
    mon(65, 'ALAKAZAM', ['psychic']),
    mon(64, 'KADABRA', ['psychic']),
    mon(122, 'MR. MIME', ['psychic']),
  ],
  editing: [
    mon(66, 'MACHOP', ['fighting']),
    mon(67, 'MACHOKE', ['fighting']),
    mon(68, 'MACHAMP', ['fighting']),
  ],
  bash: [
    mon(4, 'CHARMANDER', ['fire']),
    mon(126, 'MAGMAR', ['fire']),
    mon(77, 'PONYTA', ['fire']),
  ],
  web: [
    mon(137, 'PORYGON', ['normal']),
    mon(81, 'MAGNEMITE', ['electric', 'steel']),
    mon(82, 'MAGNETON', ['electric', 'steel']),
  ],
  git: [mon(113, 'CHANSEY', ['normal']), mon(121, 'STARMIE', ['water', 'psychic'])],
  thinking: [
    mon(63, 'ABRA', ['psychic']),
    mon(79, 'SLOWPOKE', ['water', 'psychic']),
    mon(96, 'DROWZEE', ['psychic']),
  ],
  spawning: [mon(133, 'EEVEE', ['normal']), mon(16, 'PIDGEY', ['normal', 'flying'])],
};

/**
 * The Pokemon a trainer sends out for this work, or `null` when nothing should
 * be out at all. Idle and waiting deliberately field nothing: an empty-handed
 * trainer is the clearest possible signal that a session is not working.
 */
export function speciesForActivity(
  activity: Activity,
  seed: string,
  isPrimary: boolean,
): SpeciesEntry | null {
  if (activity === 'idle' || activity === 'waiting') return null;

  if (isPrimary) {
    const ash = ASH_TEAM[activity];
    if (ash) return ash;
  }

  const pool = ACTIVITY_POOLS[activity];
  if (!pool || pool.length === 0) return null;
  return pool[hashString(`${seed}:${activity}`) % pool.length];
}

/** Every dex number the app can display - used by scripts/fetch-sprites.mjs. */
export const ALL_DEX_NUMBERS: number[] = [
  ...new Set(
    [
      ...Object.values(ASH_TEAM),
      ...Object.values(ACTIVITY_POOLS).flat(),
    ].map((s) => s.dex),
  ),
].sort((a, b) => a - b);

/* ------------------------------------------------------------------ */
/* Trainers                                                            */
/* ------------------------------------------------------------------ */

/**
 * Trainer class names, picked from the session id. Index 0 is the primary.
 *
 * Order matters: this is index-aligned with SHEET_FOR_CLASS in
 * `client/src/lab/people.ts`, so every name here must have a real FRLG
 * overworld sprite to go with it.
 */
export const TRAINER_CLASSES = [
  'CHAMPION',
  'YOUNGSTER',
  'LASS',
  'BUG CATCHER',
  'SCIENTIST',
  'ACE TRAINER',
  'HIKER',
  'BEAUTY',
  'POKéMANIAC',
  'PICNICKER',
  'CAMPER',
] as const;

/** Number of distinct trainer sprite palettes the client can draw. */
export const TRAINER_LOOK_COUNT = TRAINER_CLASSES.length;

/** FNV-1a. Stable across processes, unlike a JS object hash. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Which trainer sprite and class a session gets. The primary session always
 * takes slot 0 (CHAMPION); everyone else hashes into the remaining slots.
 */
export function trainerLookForId(id: string, isPrimary: boolean): number {
  if (isPrimary) return 0;
  return 1 + (hashString(id) % (TRAINER_LOOK_COUNT - 1));
}

export function trainerClassFor(look: number): string {
  return TRAINER_CLASSES[look % TRAINER_LOOK_COUNT];
}

/* ------------------------------------------------------------------ */
/* Progression                                                         */
/* ------------------------------------------------------------------ */

/** Tool-call counts at which a trainer earns a badge. */
export const BADGE_THRESHOLDS = [10, 25, 50, 75, 120, 175, 250, 350] as const;

export function badgesForToolCalls(toolCalls: number): number {
  return BADGE_THRESHOLDS.filter((t) => toolCalls >= t).length;
}

/** Progress toward the next badge, 0..1. Reaches 1 at the final threshold. */
export function badgeProgress(toolCalls: number): number {
  const earned = badgesForToolCalls(toolCalls);
  if (earned >= BADGE_THRESHOLDS.length) return 1;
  const floor = earned === 0 ? 0 : BADGE_THRESHOLDS[earned - 1];
  const ceiling = BADGE_THRESHOLDS[earned];
  return Math.max(0, Math.min(1, (toolCalls - floor) / (ceiling - floor)));
}

/**
 * A trainer "level", shown on the roster. Purely cosmetic: it maps tool calls
 * onto a 1-100 curve so the number moves fast early and slows down.
 */
export function levelForStats(toolCalls: number): number {
  return Math.max(1, Math.min(100, Math.floor(Math.sqrt(toolCalls) * 6) + 1));
}

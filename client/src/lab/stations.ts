import type { Activity, PokemonType } from '@agentshell/shared';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  TILES,
  TILE_HEIGHT,
  activityFurniture,
  allowsFlight,
  championTile,
  homeTiles,
  isWalkable,
  typeFurniture,
  type TileKind,
} from './labMap.js';
import type { Tile } from './pathfinding.js';

/**
 * Where each Pokemon goes.
 *
 * Slots are derived from the map rather than hard-coded: for every piece of
 * furniture that hosts something, the walkable tiles beside it become station
 * slots, and the Pokemon standing there faces the furniture. Edit the map's
 * rows, or point it at different furniture, and the stations move with it.
 *
 * Two things decide which furniture a Pokemon is sent to:
 *
 * 1. **What it is doing.** The original rule, and still the default: a
 *    bookshelf in Oak's lab, a noticeboard in Ecruteak.
 * 2. **What it is.** A map may also tag furniture with a Pokemon *type*, and a
 *    type it tags wins over the activity - which is what puts Blastoise in the
 *    fountain and Charizard at the Burned Tower whatever they are working on.
 *    Oak's lab tags nothing, so it behaves exactly as it always did.
 *
 * All of it is derived, and `resetStations` throws it away when the map
 * changes.
 */

export interface StationSlot {
  tile: Tile;
  /** Direction to face while working: 0 down, 1 left, 2 right, 3 up. */
  facing: 0 | 1 | 2 | 3;
}

const DIRECTIONS: Array<{ d: [number, number]; facing: 0 | 1 | 2 | 3 }> = [
  { d: [0, -1], facing: 3 }, // furniture is north -> face up
  { d: [1, 0], facing: 2 },
  { d: [0, 1], facing: 0 },
  { d: [-1, 0], facing: 1 },
];

/**
 * Walkable tiles beside any of these kinds, memoised by the set asked for.
 *
 * The same furniture is asked for from two directions now - once as an
 * activity's station, once as a type's - so this is keyed by the kinds
 * themselves rather than by either of the things that wanted them.
 */
const slotCache = new Map<string, StationSlot[]>();

function slotsForKinds(kinds: TileKind[]): StationSlot[] {
  const key = kinds.join(',');
  const hit = slotCache.get(key);
  if (hit) return hit;

  const wanted = new Set(kinds);
  const slots: StationSlot[] = [];
  const seen = new Set<number>();

  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      if (!wanted.has(TILES[y][x])) continue;
      for (const { d, facing } of DIRECTIONS) {
        const nx = x - d[0];
        const ny = y - d[1];
        if (!isWalkable(nx, ny)) continue;
        const k = ny * MAP_WIDTH + nx;
        if (seen.has(k)) continue;
        seen.add(k);
        slots.push({ tile: [nx, ny], facing });
      }
    }
  }

  slotCache.set(key, slots);
  return slots;
}

/** Walkable tiles on a ring, used for the open-floor "thinking" station. */
function ringAround(cx: number, cy: number, radius: number): StationSlot[] {
  const slots: StationSlot[] = [];
  for (let a = 0; a < 16; a++) {
    const angle = (a / 16) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(angle) * radius);
    const y = Math.round(cy + Math.sin(angle) * radius);
    if (!isWalkable(x, y)) continue;
    if (slots.some((s) => s.tile[0] === x && s.tile[1] === y)) continue;
    slots.push({ tile: [x, y], facing: 0 });
  }
  return slots;
}

let thinkingRing: StationSlot[] | null = null;

/**
 * Forget everything derived from the map.
 *
 * Called when the active map changes, before any actor is built for the new
 * one. `LabRenderer` is recreated wholesale on a map switch and calls this in
 * its constructor, which is what guarantees the ordering.
 */
export function resetStations(): void {
  slotCache.clear();
  thinkingRing = null;
  claims.clear();
  homeClaims.clear();
}

export function stationSlots(activity: Activity): StationSlot[] {
  // Waiting means "stay exactly where you are", so it has no station at all.
  if (activity === 'waiting') return [];

  const kinds = activityFurniture()[activity];
  const slots = kinds ? slotsForKinds(kinds) : [];
  if (slots.length > 0) return slots;

  // Thinking is the one activity a map may either place or leave to us: Oak's
  // lab has nowhere obvious for it, so it falls back to the open floor around
  // the ball table, while Ecruteak sends it to the DANCE THEATRE. Anything else
  // with no furniture of its own lands there too rather than nowhere.
  thinkingRing ??= ringAround(MAP_WIDTH / 2, MAP_HEIGHT / 2 - 3, 3);
  return thinkingRing;
}

/**
 * Which furniture a Pokemon of these types, doing this work, belongs at.
 *
 * Types are matched in the species' own order, so a Charizard is a fire type
 * first and a flying type second - it circles the Burned Tower, not the Bell
 * Tower. A tagged type only wins if it actually has somewhere to stand on this
 * map; otherwise the activity's own furniture is used.
 */
function resolveKinds(
  activity: Activity,
  types: readonly PokemonType[],
): TileKind[] | null {
  const byType = typeFurniture();

  // Flight beats element, where a map allows flying at all. A flying type is
  // defined by how it moves rather than what it is made of, and it can only
  // circle the landmark it was actually posted to - so Charizard is put on the
  // BELL TOWER by its second type rather than left at the Burned Tower's wall
  // by its first.
  const ordered =
    allowsFlight() && types.includes('flying')
      ? ['flying' as PokemonType, ...types]
      : types;

  for (const type of ordered) {
    const kinds = byType[type];
    if (kinds && slotsForKinds(kinds).length > 0) return kinds;
  }
  return activityFurniture()[activity] ?? null;
}

/**
 * The landmark a Pokemon is posted to, as something to fly around.
 *
 * A flying type does not stand at a wall like everything else - it circles the
 * whole building - so this is the centre of the furniture cluster it was
 * assigned to, how far out to orbit it, and how high to do it. Derived from the
 * same tiles the station slots came from, so it moves with the map.
 */
export interface Landmark {
  /** Centre of the cluster, in tile space. */
  cx: number;
  cy: number;
  /** Orbit radius, in tiles: clear of the widest part of the cluster. */
  radius: number;
  /** Cruising height, in world units: clear of the tallest part of it. */
  altitude: number;
}

/** How far outside the building's own footprint to circle, in tiles. */
const ORBIT_CLEARANCE = 1.6;
/** How far above a part of it to fly, in world units, when clearing that part. */
const ORBIT_HEIGHT = 1.8;
/**
 * How far up a tall landmark to cruise, as a fraction of its full height.
 *
 * Not the top: nine storeys up, Charizard is a speck unless the camera pulls
 * right out, and the point of it is to be seen from the street. Half the Bell
 * Tower puts it level with the second tier, against the building rather than
 * above the skyline. Floored at "clear of the lowest part of the
 * cluster", so a squat landmark - the Burned Tower, one height all through - is
 * still flown over rather than through.
 */
const ORBIT_FRACTION = 0.5;

export function landmarkFor(
  activity: Activity,
  types: readonly PokemonType[],
): Landmark | null {
  const kinds = resolveKinds(activity, types);
  if (!kinds) return null;

  const wanted = new Set(kinds);
  const tiles: Tile[] = [];
  let tallest = 0;
  let lowest = Infinity;
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const kind = TILES[y][x];
      if (!wanted.has(kind)) continue;
      tiles.push([x, y]);
      const height = TILE_HEIGHT[kind] ?? 0;
      tallest = Math.max(tallest, height);
      lowest = Math.min(lowest, height);
    }
  }
  if (tiles.length === 0) return null;

  const cx = tiles.reduce((a, t) => a + t[0], 0) / tiles.length;
  const cy = tiles.reduce((a, t) => a + t[1], 0) / tiles.length;
  const reach = tiles.reduce((a, t) => Math.max(a, Math.hypot(t[0] - cx, t[1] - cy)), 0);

  return {
    cx,
    cy,
    radius: reach + ORBIT_CLEARANCE,
    altitude: Math.min(
      tallest + ORBIT_HEIGHT,
      Math.max(tallest * ORBIT_FRACTION, lowest + ORBIT_HEIGHT),
    ),
  };
}

/* ------------------------------------------------------------------ */
/* Slot allocation                                                     */
/* ------------------------------------------------------------------ */

/**
 * Where trainers stand.
 *
 * Deliberately out in the open floor rather than at the furniture: the trainer
 * holds a position and sends Pokemon out to the stations, so these need to be
 * spread out, clear of the walkways, and clear of every work station.
 */
const homeClaims = new Map<number, string>();

/**
 * Claim a standing spot for a trainer, keeping it for the session's lifetime.
 *
 * The primary session gets the map's champion tile when it has one - the middle
 * of town in Ecruteak - so the session you are most likely watching is in the
 * middle of the picture and its party fans out from there.
 */
export function claimHome(agentId: string, isPrimary = false): Tile {
  for (const [key, owner] of homeClaims) {
    if (owner === agentId) return [key % MAP_WIDTH, Math.floor(key / MAP_WIDTH)];
  }

  const champion = isPrimary ? championTile() : null;
  if (champion && !homeClaims.has(tileKey(champion))) {
    homeClaims.set(tileKey(champion), agentId);
    return champion;
  }

  for (const tile of homeTiles()) {
    const key = tileKey(tile);
    if (homeClaims.has(key)) continue;
    homeClaims.set(key, agentId);
    return tile;
  }

  // More trainers than spots: double up on one rather than refusing to place.
  const spots = homeTiles();
  return spots[hashTile(agentId) % spots.length];
}

export function releaseHome(agentId: string): void {
  for (const [key, owner] of homeClaims) {
    if (owner === agentId) homeClaims.delete(key);
  }
}

function hashTile(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * tile key -> owner, so two Pokemon never share a spot.
 *
 * The owner is `${agentId}:${activity}`, not just the agent: one trainer can
 * have several Pokemon out at once and each needs its own place to stand.
 */
const claims = new Map<number, string>();

const tileKey = (t: Tile): number => t[1] * MAP_WIDTH + t[0];

export function releaseSlot(owner: string): void {
  for (const [k, held] of claims) {
    if (held === owner) claims.delete(k);
  }
}

/** Release every slot held by a trainer, whatever it had out. */
export function releaseAllSlots(agentId: string): void {
  const prefix = `${agentId}:`;
  for (const [k, held] of claims) {
    if (held === agentId || held.startsWith(prefix)) claims.delete(k);
  }
}

/**
 * Claim the free slot closest to where the agent already is, so Pokemon spread
 * along a bookshelf instead of stacking on its first tile.
 *
 * `types` is what makes a map able to place by species: if the map tags any of
 * them, those slots are used and the activity's station is ignored.
 */
export function claimSlot(
  owner: string,
  activity: Activity,
  from: Tile,
  types: readonly PokemonType[] = [],
): StationSlot | null {
  const kinds = resolveKinds(activity, types);
  const preferred = kinds ? slotsForKinds(kinds) : [];
  const slots = preferred.length > 0 ? preferred : stationSlots(activity);
  if (slots.length === 0) return null;

  releaseSlot(owner);

  let best: StationSlot | null = null;
  let bestCost = Infinity;
  for (const slot of slots) {
    const k = tileKey(slot.tile);
    const held = claims.get(k);
    if (held && held !== owner) continue;
    const cost =
      Math.abs(slot.tile[0] - from[0]) + Math.abs(slot.tile[1] - from[1]);
    if (cost < bestCost) {
      bestCost = cost;
      best = slot;
    }
  }

  if (!best) {
    // Every slot is taken - fall back to any of them and allow crowding.
    best = slots[Math.floor(Math.random() * slots.length)];
  }
  claims.set(tileKey(best.tile), owner);
  return best;
}

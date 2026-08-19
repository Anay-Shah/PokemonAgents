import type { Activity } from '@pokelab/shared';
import { MAP_HEIGHT, MAP_WIDTH, TILES, isWalkable, type TileKind } from './labMap.js';
import type { Tile } from './pathfinding.js';

/**
 * Where each activity happens.
 *
 * Slots are derived from the map rather than hard-coded: for every piece of
 * furniture that hosts an activity, the walkable tiles beside it become station
 * slots, and the Pokemon standing there faces the furniture. Edit `labMap.ts`
 * and the stations move with it.
 */

/** Furniture a Pokemon stands next to, per activity. */
const ACTIVITY_FURNITURE: Partial<Record<Activity, TileKind[]>> = {
  reading: ['bookshelf'],
  editing: ['machine'],
  bash: ['coil', 'tank'],
  web: ['monitor', 'desk'],
  git: ['storage'],
  spawning: ['balltable'],
  idle: ['mat', 'plant'],
};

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

function buildSlots(): Record<Activity, StationSlot[]> {
  const out = {} as Record<Activity, StationSlot[]>;

  for (const activity of Object.keys(ACTIVITY_FURNITURE) as Activity[]) {
    const kinds = new Set(ACTIVITY_FURNITURE[activity]!);
    const slots: StationSlot[] = [];
    const seen = new Set<number>();

    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (!kinds.has(TILES[y][x])) continue;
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
    out[activity] = slots;
  }

  // Thinking and waiting have no furniture: thinking uses the open floor around
  // the ball table, waiting means "stay exactly where you are".
  out.thinking = ringAround(MAP_WIDTH / 2, MAP_HEIGHT / 2 - 3, 3);
  out.waiting = [];

  return out;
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

let cached: Record<Activity, StationSlot[]> | null = null;

export function stationSlots(activity: Activity): StationSlot[] {
  cached ??= buildSlots();
  const slots = cached[activity];
  return slots && slots.length > 0 ? slots : cached.thinking;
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
// Ordered so the first few trainers land far apart rather than filling one row
// left to right, which left the whole south half of the lab empty.
const HOME_TILES: Tile[] = [
  [8, 6],
  [23, 16],
  [19, 6],
  [12, 16],
  [23, 6],
  [8, 16],
  [12, 6],
  [19, 16],
  [8, 11],
  [23, 11],
  [12, 20],
  [19, 20],
];

const homeClaims = new Map<number, string>();

/** Claim a standing spot for a trainer, keeping it for the session's lifetime. */
export function claimHome(agentId: string): Tile {
  for (const [key, owner] of homeClaims) {
    if (owner === agentId) return [key % MAP_WIDTH, Math.floor(key / MAP_WIDTH)];
  }

  for (const tile of HOME_TILES) {
    const key = tileKey(tile);
    if (homeClaims.has(key)) continue;
    homeClaims.set(key, agentId);
    return tile;
  }

  // More trainers than spots: double up on one rather than refusing to place.
  return HOME_TILES[hashTile(agentId) % HOME_TILES.length];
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
 * Claim the free slot for `activity` closest to where the agent already is, so
 * Pokemon spread along a bookshelf instead of stacking on its first tile.
 */
export function claimSlot(owner: string, activity: Activity, from: Tile): StationSlot | null {
  const slots = stationSlots(activity);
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

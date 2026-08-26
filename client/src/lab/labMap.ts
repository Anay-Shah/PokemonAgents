import type { Activity, PokemonType } from '@agentshell/shared';
import { DEFAULT_MAP_ID, mapById, type MapId } from './maps/index.js';
import type { Npc, TileKind, WorldMap } from './maps/types.js';

/**
 * The active map, and everything derived from it.
 *
 * This used to *be* Oak's lab. It is now the one place that knows which map is
 * being drawn, so that every consumer - collision, pathfinding, stations, the
 * minimap, the 3D build - can go on importing plain values and stay ignorant of
 * there being more than one place.
 *
 * The exported bindings are `let` on purpose: ES module exports are live, so
 * reassigning them in `setActiveMap` updates every importer without anyone
 * having to re-read anything. Nothing outside this module may assign to them.
 */

export const TILE = 1;

export type { TileKind, Npc, MapTheme, TileMaterialSet } from './maps/types.js';
export type { MapId } from './maps/index.js';

let active: WorldMap = mapById(DEFAULT_MAP_ID);

export let MAP: WorldMap = active;
export let MAP_WIDTH = 0;
export let MAP_HEIGHT = 0;
export let TILES: TileKind[][] = [];
export let TILE_HEIGHT: Record<TileKind, number> = {} as Record<TileKind, number>;
export let SIDE_REPEAT: Partial<Record<TileKind, number>> = {};
export let EMISSIVE_TILES: Set<TileKind> = new Set();
export let PLAYER_SPAWN: [number, number] = [0, 0];
export let NPCS: Npc[] = [];

let walkableKinds: Set<TileKind> = new Set();

/**
 * Point the whole client at a different map.
 *
 * Callers are responsible for rebuilding anything that cached map-derived
 * state - `LabRenderer` is recreated wholesale, which is what makes this safe.
 */
export function setActiveMap(id: MapId): void {
  active = mapById(id);
  refresh();
}

export function activeMap(): WorldMap {
  return active;
}

function refresh(): void {
  const rows = active.rows;
  if (rows.some((r) => r.length !== rows[0].length)) {
    throw new Error(`${active.id}: every row must be the same width`);
  }

  MAP = active;
  MAP_WIDTH = rows[0].length;
  MAP_HEIGHT = rows.length;
  TILES = rows.map((row) => [...row].map((ch) => active.legend[ch] ?? 'void'));

  // Filled out from the map's sparse table so consumers can index it freely:
  // a kind with no declared height is flat.
  const heights = {} as Record<TileKind, number>;
  for (const row of TILES) {
    for (const kind of row) heights[kind] = active.heights[kind] ?? 0;
  }
  heights.void = 0;
  TILE_HEIGHT = heights;

  SIDE_REPEAT = active.sideRepeat;
  EMISSIVE_TILES = new Set(active.emissive);
  PLAYER_SPAWN = active.playerSpawn;
  NPCS = active.npcs;
  walkableKinds = new Set(active.walkable);
}

refresh();

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export function tileAt(x: number, y: number): TileKind {
  if (y < 0 || y >= MAP_HEIGHT || x < 0 || x >= MAP_WIDTH) return 'void';
  return TILES[y][x];
}

export function isWalkable(x: number, y: number): boolean {
  return walkableKinds.has(tileAt(x, y));
}

/** Which furniture hosts each kind of work on this map. */
export function activityFurniture(): Partial<Record<Activity, TileKind[]>> {
  return active.activityFurniture;
}

/** Which place each Pokemon type is drawn to, if this map places by type. */
export function typeFurniture(): Partial<Record<PokemonType, TileKind[]>> {
  return active.typeFurniture ?? {};
}

/** Where trainers stand, in the order they are handed out. */
export function homeTiles(): Array<[number, number]> {
  return active.homeTiles;
}

/** Whether flying types circle their landmark here rather than standing at it. */
export function allowsFlight(): boolean {
  return active.allowsFlight === true;
}

/** Where the primary session stands, if this map reserves a spot for it. */
export function championTile(): [number, number] | null {
  return active.championTile ?? null;
}

/**
 * Convert tile coordinates to world space. The map is centred on the origin so
 * the camera can orbit around the middle of it.
 */
export function tileToWorld(x: number, y: number): [number, number] {
  return [x - MAP_WIDTH / 2 + 0.5, y - MAP_HEIGHT / 2 + 0.5];
}

export function worldToTile(wx: number, wz: number): [number, number] {
  return [
    Math.round(wx + MAP_WIDTH / 2 - 0.5),
    Math.round(wz + MAP_HEIGHT / 2 - 0.5),
  ];
}

/* ------------------------------------------------------------------ */
/* Furniture clearance                                                 */
/* ------------------------------------------------------------------ */

/**
 * How far a character is held back from the face of a solid tile, in tiles.
 *
 * Sprites are billboards a good deal wider than the tile they stand on, and
 * they lean back to meet the camera, so a character standing dead centre on the
 * tile beside a bookcase genuinely intersects it - which is what made Pikachu
 * look like it was filed among the books. Furniture is also drawn slightly
 * inset (see `FURNITURE_INSET` in buildRoom), and the two together leave a
 * visible margin around everything solid.
 */
export const FURNITURE_CLEARANCE = 0.34;

/**
 * How much to nudge a character away from any solid tile it is pressed against.
 *
 * Applied to the drawn position only - the tile a character logically occupies
 * never changes, so pathfinding, station slots and interaction ranges are all
 * untouched. Returns [0, 0] out in the open, which is the common case.
 */
export function clearanceOffset(
  wx: number,
  wz: number,
  clearance = FURNITURE_CLEARANCE,
): [number, number] {
  const [tx, ty] = worldToTile(wx, wz);
  const [cx, cz] = tileToWorld(tx, ty);

  // Position within the tile, each in -0.5..0.5.
  const fx = wx - cx;
  const fz = wz - cz;

  let ox = 0;
  let oz = 0;

  const toEast = 0.5 - fx;
  if (toEast < clearance && !isWalkable(tx + 1, ty)) ox -= clearance - toEast;
  const toWest = 0.5 + fx;
  if (toWest < clearance && !isWalkable(tx - 1, ty)) ox += clearance - toWest;

  const toSouth = 0.5 - fz;
  if (toSouth < clearance && !isWalkable(tx, ty + 1)) oz -= clearance - toSouth;
  const toNorth = 0.5 + fz;
  if (toNorth < clearance && !isWalkable(tx, ty - 1)) oz += clearance - toNorth;

  return [ox, oz];
}

/**
 * Professor Oak's Research Lab.
 *
 * Authored as ASCII so the layout is readable and editable in place. It follows
 * the FireRed/LeafGreen interior - bookshelf banks along the north wall and in
 * both southern corners, Oak's desk and PC at the top-left, the teal Poke Ball
 * table dead centre, and striped lab machines flanking both side walls - then
 * extends south past a low partition into an annex so a dozen agents have room
 * to spread out.
 *
 * 1 tile = 1 world unit = 16 texture pixels.
 */

export const TILE = 1;

export type TileKind =
  | 'void'
  | 'floor'
  | 'mat'
  | 'door'
  | 'wall'
  | 'partition'
  | 'bookshelf'
  | 'machine'
  | 'desk'
  | 'monitor'
  | 'balltable'
  | 'storage'
  | 'plant'
  | 'coil'
  | 'tank';

const LEGEND: Record<string, TileKind> = {
  '#': 'wall',
  '.': 'floor',
  m: 'mat',
  d: 'door',
  w: 'partition',
  B: 'bookshelf',
  C: 'machine',
  D: 'desk',
  P: 'monitor',
  T: 'balltable',
  X: 'storage',
  p: 'plant',
  c: 'coil',
  t: 'tank',
};

// prettier-ignore
const ROWS: string[] = [
  '################################', //  0  north wall
  '#DDDP..BBBBBBBBBBBBBB..XX..cc..#', //  1  Oak's desk + PC | bookshelf bank | storage | coils
  '#..............................#', //  2  service aisle in front of the north wall
  '#CC..........................CC#', //  3  lab machine counters (west + east)
  '#CC..........................CC#', //  4
  '#CC..........................CC#', //  5
  '#..............................#', //  6
  '#..............................#', //  7
  '#.............TTT..............#', //  8  the Poke Ball table
  '#..............................#', //  9
  '#..............................#', // 10
  '#CC..........................CC#', // 11  second bank of machines
  '#CC..........................CC#', // 12
  '#CC..........................CC#', // 13
  '#..............................#', // 14
  '#.p..........................p.#', // 15  potted plants
  '#..............................#', // 16
  '#wwwwwww......wwww......wwwwwww#', // 17  low partition, two gaps
  '#..............................#', // 18
  '#BBBBBBB....tt....tt....BBBBBBB#', // 19  corner bookshelf banks + specimen tanks
  '#..............................#', // 20
  '#..............................#', // 21
  '#.............mmmm.............#', // 22  entrance mat
  '###############dd###############', // 23  south wall + door
];

export const MAP_WIDTH = ROWS[0].length;
export const MAP_HEIGHT = ROWS.length;

if (ROWS.some((r) => r.length !== MAP_WIDTH)) {
  throw new Error('labMap: every row must be the same width');
}

export const TILES: TileKind[][] = ROWS.map((row) =>
  [...row].map((ch) => LEGEND[ch] ?? 'void'),
);

const WALKABLE = new Set<TileKind>(['floor', 'mat', 'door']);

export function tileAt(x: number, y: number): TileKind {
  if (y < 0 || y >= MAP_HEIGHT || x < 0 || x >= MAP_WIDTH) return 'void';
  return TILES[y][x];
}

export function isWalkable(x: number, y: number): boolean {
  return WALKABLE.has(tileAt(x, y));
}

/** How tall each tile kind stands, in world units. 0 = flat floor. */
export const TILE_HEIGHT: Record<TileKind, number> = {
  void: 0,
  floor: 0,
  mat: 0,
  door: 0,
  // Walls are deliberately shorter than a real room. Any taller and the wall
  // nearest the camera occludes half the lab at the default tilt.
  wall: 2.5,
  partition: 0.9,
  bookshelf: 2.0,
  machine: 1.0,
  desk: 0.85,
  monitor: 1.5,
  balltable: 0.75,
  storage: 1.3,
  plant: 0.95,
  coil: 1.7,
  tank: 1.6,
};

/**
 * How many times the 16px side texture tiles vertically. Set per kind rather
 * than derived from height: the bookcase art already contains three shelves, so
 * repeating it would shrink the books into mush.
 */
export const SIDE_REPEAT: Partial<Record<TileKind, number>> = {
  wall: 2,
  bookshelf: 1,
  partition: 1,
};

/** Tiles that glow - they get a point light and are excluded from palette clamp. */
export const EMISSIVE_TILES = new Set<TileKind>(['monitor', 'storage', 'coil', 'tank']);

/**
 * Convert tile coordinates to world space. The map is centred on the origin so
 * the camera can orbit around the middle of the lab.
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

/** Where the player trainer starts: just inside the south door, on the mat. */
export const PLAYER_SPAWN: [number, number] = [15, 21];

/* ------------------------------------------------------------------ */
/* Static cast                                                         */
/* ------------------------------------------------------------------ */

import type { CastId } from './people.js';
import type { Facing } from './overworldSprites.js';

export interface Npc {
  /** Which overworld sheet to draw. */
  cast: CastId;
  tile: [number, number];
  /** Which way they stand, before the camera-relative adjustment. */
  facing: Facing;
  name: string;
  line: string;
}

/**
 * The lab's permanent residents. Gary is the CHAMPION trainer now, so the old
 * rival NPC would have been a duplicate - Oak's granddaughter Daisy stands
 * there instead.
 */
export const NPCS: Npc[] = [
  {
    cast: 'oak',
    tile: [6, 8],
    facing: 'east',
    name: 'PROF. OAK',
    line: 'Ah, there you are! Every POKéMON here is one of your agents at work.',
  },
  {
    cast: 'aide',
    tile: [10, 4],
    facing: 'south',
    name: 'LAB AIDE',
    line: 'The ones by the shelves are reading files. Busy, busy!',
  },
  {
    cast: 'aide',
    tile: [24, 12],
    facing: 'west',
    name: 'LAB AIDE',
    line: 'When one calls for help, SQUIRTLE fetches them from the ball table.',
  },
  {
    cast: 'daisy',
    tile: [18, 10],
    facing: 'west',
    name: 'DAISY',
    line: 'Grandpa never stops working. You two have that in common!',
  },
];

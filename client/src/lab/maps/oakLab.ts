import { getLabTileTextures } from '../textures.js';
import type { Npc, TileKind, WorldMap } from './types.js';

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
  G: 'chalkboard',
};

// prettier-ignore
const ROWS: string[] = [
  '################################', //  0  north wall
  '#DDDP..BBBBBBBBBBBBBB..XX..cc..#', //  1  Oak's desk + PC | bookshelf bank | storage | coils
  '#..............................#', //  2  service aisle
  '#CC..........................CC#', //  3  lab machine counters (west + east)
  '#CC..........................CC#', //  4
  '#CC..........................CC#', //  5
  '#..............................#', //  6
  '#...G..........................#', //  7  chalkboard beside Oak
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

/**
 * The lab's permanent residents. Gary is the CHAMPION trainer now, so the old
 * rival NPC would have been a duplicate - Oak's granddaughter Daisy stands
 * there instead.
 */
const NPCS: Npc[] = [
  {
    cast: 'oak',
    tile: [6, 8],
    facing: 'south',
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

export const OAK_LAB: WorldMap = {
  id: 'oak-lab',
  label: "OAK'S LAB",

  rows: ROWS,
  legend: LEGEND,

  ground: 'floor',
  flats: ['mat', 'door'],
  walkable: ['floor', 'mat', 'door'],

  heights: {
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
    chalkboard: 1.8,
  },
  sideRepeat: {
    wall: 2,
    bookshelf: 1,
    partition: 1,
    chalkboard: 1,
  },
  emissive: ['monitor', 'storage', 'coil', 'tank', 'chalkboard'],
  glowColor: {
    monitor: 0x6fd8ff,
    storage: 0x6fd8ff,
    coil: 0x9fe8ff,
    tank: 0x4ea8d8,
    chalkboard: 0x1a3aff,
  },

  activityFurniture: {
    reading: ['bookshelf'],
    editing: ['machine'],
    bash: ['coil', 'tank'],
    web: ['monitor', 'desk'],
    git: ['storage'],
    spawning: ['balltable'],
    idle: ['mat', 'plant'],
  },

  /** Just inside the south door, on the mat. */
  playerSpawn: [15, 21],

  // Ordered so the first few trainers land far apart rather than filling one
  // row left to right, which left the whole south half of the lab empty.
  homeTiles: [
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
  ],
  npcs: NPCS,

  // The lab interior is bright and near-white in the source art, so the fill is
  // strong and only faintly warm.
  theme: {
    background: '#1b2430',
    hemiSky: '#ffffff',
    hemiGround: '#b6c4ce',
    hemiIntensity: 1.45,
    ambientIntensity: 0.5,
    keyColor: '#fffaf2',
    keyIntensity: 1.05,
    rimColor: '#cfe2ff',
    rimIntensity: 0.35,
  },

  textures: getLabTileTextures,

  minimapColors: {
    wall: '#5b686c',
    partition: '#98a4aa',
    bookshelf: '#2f6bb0',
    machine: '#5aa0e0',
    desk: '#aab6ba',
    monitor: '#5fd8f8',
    balltable: '#4ec9a6',
    storage: '#5fd8f8',
    plant: '#4ea85a',
    coil: '#9fe8ff',
    tank: '#3f7fa8',
    mat: '#e2584a',
    door: '#e2584a',
    floor: '#e8eded',
  },
};

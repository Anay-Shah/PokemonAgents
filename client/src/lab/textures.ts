import * as THREE from 'three';
import type { TileKind, TileMaterialSet } from './maps/types.js';

/**
 * Every surface in Oak's lab is a 16x16 pixel-art tile drawn here at runtime.
 *
 * Authoring them as character grids keeps them readable and editable, keeps the
 * repo free of ripped ROM assets, and guarantees the exact palette discipline
 * that makes the low-resolution render pass read as GBA-era art.
 *
 * The grid-to-texture machinery is exported: every map draws its tiles this
 * way, each against its own palette.
 */

/** Palette lifted from the FireRed/LeafGreen lab interior. */
const PALETTE: Record<string, string> = {
  '.': '#eef2f2', // floor white
  ',': '#dde4e5', // floor shade
  ';': '#c9d2d4', // floor line
  o: '#8d999c', // outline grey
  O: '#5b686c', // deep outline
  w: '#e7ecee', // wall white
  W: '#cdd6d9', // wall shade
  b: '#5aa0e0', // book blue light
  B: '#2f6bb0', // book blue dark
  y: '#f8d24a', // book yellow
  r: '#e2584a', // book red / trim
  g: '#63c07a', // book green
  s: '#f8fafa', // shelf frame white
  m: '#aab6ba', // metal
  M: '#79868b', // metal dark
  c: '#1d3550', // screen dark
  C: '#5fd8f8', // screen glow
  t: '#4ec9a6', // table teal
  T: '#2f9c7e', // table teal dark
  p: '#e07a8a', // table pink trim
  k: '#3c2f2a', // dark brown
  n: '#8a6a4a', // wood
  v: '#4ea85a', // plant green
  V: '#2f7a3c', // plant green dark
  e: '#c94b4b', // pokeball red
  E: '#f2f4f5', // pokeball white
  a: '#9fe8ff', // glow accent
  q: '#ede8c8', // chalkboard face — warm cream/ivory
  z: '#243a4d', // tank water dark
  Z: '#3f7fa8', // tank water
};

export type Grid = string[];

const SIZE = 16;

function gridToCanvas(grid: Grid, palette: Record<string, string>): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < SIZE; y++) {
    const row = grid[y] ?? grid[grid.length - 1];
    for (let x = 0; x < SIZE; x++) {
      const ch = row[x] ?? row[row.length - 1];
      // Magenta on purpose: an unmapped character should be impossible to miss.
      ctx.fillStyle = palette[ch] ?? '#ff00ff';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

/** A 16x16 character grid, drawn against a palette, as a crisp GBA-era tile. */
export function makeTileTexture(
  grid: Grid,
  palette: Record<string, string>,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(gridToCanvas(grid, palette));
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Tile art                                                            */
/* ------------------------------------------------------------------ */

// prettier-ignore
const FLOOR: Grid = [
  ';;;;;;;;;;;;;;;;',
  ';..............,',
  ';..............,',
  ';....,,........,',
  ';..............,',
  ';..............,',
  ';..............,',
  ';........,,....,',
  ';..............,',
  ';..............,',
  ';..............,',
  ';..............,',
  ';....,,........,',
  ';..............,',
  ';..............,',
  ',,,,,,,,,,,,,,,,',
];

// prettier-ignore
const MAT: Grid = [
  'oooooooooooooooo',
  'o,,,,,,,,,,,,,,o',
  'o,mmmmmmmmmmmm,o',
  'o,m,,,,,,,,,,m,o',
  'o,m,mmmmmmmm,m,o',
  'o,m,m,,,,,,m,m,o',
  'o,m,m,mmmm,m,m,o',
  'o,m,m,m,,m,m,m,o',
  'o,m,m,m,,m,m,m,o',
  'o,m,m,mmmm,m,m,o',
  'o,m,m,,,,,,m,m,o',
  'o,m,mmmmmmmm,m,o',
  'o,m,,,,,,,,,,m,o',
  'o,mmmmmmmmmmmm,o',
  'o,,,,,,,,,,,,,,o',
  'oooooooooooooooo',
];

// prettier-ignore
const WALL_SIDE: Grid = [
  'OOOOOOOOOOOOOOOO',
  'wwwwwwwwwwwwwwwW',
  'wwwwwwwwwwwwwwwW',
  'wwwWwwwwwwwwwwwW',
  'wwwwwwwwwwwwwwwW',
  'WWWWWWWWWWWWWWWW',
  'wwwwwwwwwwwwwwwW',
  'wwwwwwwwwwwwwwwW',
  'wwwwwwwwwwwWwwwW',
  'wwwwwwwwwwwwwwwW',
  'WWWWWWWWWWWWWWWW',
  'wwwwwwwwwwwwwwwW',
  'wwwwwwwwwwwwwwwW',
  'wwwWwwwwwwwwwwwW',
  'wwwwwwwwwwwwwwwW',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const WALL_TOP: Grid = [
  'WWWWWWWWWWWWWWWW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WwwwwwwwwwwwwwOW',
  'WOOOOOOOOOOOOOOW',
  'WWWWWWWWWWWWWWWW',
];

/** The blue-and-white striped bookcase that lines the lab walls. */
// prettier-ignore
const BOOKSHELF: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OssssssssssssssO',
  'OsbBybgBbryBbBsO',
  'OsbBybgBbryBbBsO',
  'OsbBybgBbryBbBsO',
  'OssssssssssssssO',
  'OOOOOOOOOOOOOOOO',
  'OssssssssssssssO',
  'OsBbrbByBgbyBbsO',
  'OsBbrbByBgbyBbsO',
  'OsBbrbByBgbyBbsO',
  'OssssssssssssssO',
  'OOOOOOOOOOOOOOOO',
  'OssssssssssssssO',
  'OsyBbrBbgByrbBsO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const BOOKSHELF_TOP: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OssssssssssssssO',
  'OOOOOOOOOOOOOOOO',
];

/** Lab machine bank: white cabinet with a blue panel and a small readout. */
// prettier-ignore
const MACHINE: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OwwwwwwwwwwwwwwO',
  'OwccccwwwwccccwO',
  'OwcCCcwwwwcCCcwO',
  'OwccccwwwwccccwO',
  'OwwwwwwwwwwwwwwO',
  'OwbBbBwwwwbBbBwO',
  'OwbBbBwwwwbBbBwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OwmmmmwwwwmmmmwO',
  'OwmMMmwwwwmMMmwO',
  'OwmmmmwwwwmmmmwO',
  'OwwwwwwwwwwwwwwO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const MACHINE_TOP: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OmmmmmmmmmmmmmmO',
  'OmwwwwwwwwwwwwmO',
  'OmwwwwwwwwwwwwmO',
  'OmwwOOOOOOwwwwmO',
  'OmwwOccccOwwwwmO',
  'OmwwOcCCcOwwwwmO',
  'OmwwOccccOwwwwmO',
  'OmwwOOOOOOwwwwmO',
  'OmwwwwwwwwwwwwmO',
  'OmwwwwwwmmmmwwmO',
  'OmwwwwwwmMMmwwmO',
  'OmwwwwwwmmmmwwmO',
  'OmwwwwwwwwwwwwmO',
  'OmmmmmmmmmmmmmmO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const DESK: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OwwOOOOOOOOwwwwO',
  'OwwOnnnnnnOwwwwO',
  'OwwOnnnnnnOwwwwO',
  'OwwOnnnnnnOwwwwO',
  'OwwOOOOOOOOwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const DESK_TOP: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OwwOOOOOOwwwwwwO',
  'OwwOwwwwOwwwwwwO',
  'OwwOwwwwOwwwwwwO',
  'OwwOOOOOOwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwOOOOO',
  'OwwwwwwwwwwOnnnO',
  'OwwwwwwwwwwOnnnO',
  'OwwwwwwwwwwOOOOO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OOOOOOOOOOOOOOOO',
];

/** Oak's PC. The screen is the brightest surface in the lab. */
// prettier-ignore
const MONITOR: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OwwwwwwwwwwwwwwO',
  'OwOOOOOOOOOOOOwO',
  'OwOccccccccccOwO',
  'OwOcCCCCCCCCcOwO',
  'OwOcCaaaaaaCcOwO',
  'OwOcCaCCCCaCcOwO',
  'OwOcCaCaaCaCcOwO',
  'OwOcCaCCCCaCcOwO',
  'OwOcCaaaaaaCcOwO',
  'OwOcCCCCCCCCcOwO',
  'OwOccccccccccOwO',
  'OwOOOOOOOOOOOOwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OOOOOOOOOOOOOOOO',
];

/** The teal table that holds the three starter Poke Balls. */
// prettier-ignore
const BALLTABLE_TOP: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OttttttttttttttO',
  'OtTTTTTTTTTTTTtO',
  'OtTOOOOOOOOOOTtO',
  'OtTOEEeeeeEEOTtO',
  'OtTOEeeeeeeEOTtO',
  'OtTOeeeeeeeeOTtO',
  'OtTOEEEEEEEEOTtO',
  'OtTOEEEEEEEEOTtO',
  'OtTOOOOOOOOOOTtO',
  'OtTTTTTTTTTTTTtO',
  'OttttttttttttttO',
  'OppppppppppppppO',
  'OppppppppppppppO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const BALLTABLE_SIDE: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OttttttttttttttO',
  'OtTTTTTTTTTTTTtO',
  'OppppppppppppppO',
  'OppppppppppppppO',
  'OppppppppppppppO',
  'OOOOOOOOOOOOOOOO',
  'OwwOOOOOOOOOOwwO',
  'OwwOwwwwwwwwOwwO',
  'OwwOwwwwwwwwOwwO',
  'OwwOwwwwwwwwOwwO',
  'OwwOOOOOOOOOOwwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OOOOOOOOOOOOOOOO',
];

/** The trainer PC / storage box on the north wall. */
// prettier-ignore
const STORAGE: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OwwwwwwwwwwwwwwO',
  'OwOOOOOOOOOOOOwO',
  'OwOccccccccccOwO',
  'OwOcCCaaaaCCcOwO',
  'OwOcCaaaaaaCcOwO',
  'OwOccccccccccOwO',
  'OwOOOOOOOOOOOOwO',
  'OwwwwwwwwwwwwwwO',
  'OwmmmmwwwwmmmmwO',
  'OwmMMmwwwwmMMmwO',
  'OwmmmmwwwwmmmmwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const PLANT: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OOOOvvOOvvOOOOOO',
  'OOOvvvvvvvvOOOOO',
  'OOvvVvvvvVvvOOOO',
  'OvvvvvvvvvvvvOOO',
  'OvVvvvvvvvvVvOOO',
  'OOvvvvvvvvvvOOOO',
  'OOOvvvVvVvvvOOOO',
  'OOOOvvvvvvOOOOOO',
  'OOOOOOvvOOOOOOOO',
  'OOOOOnnnnOOOOOOO',
  'OOOOnnnnnnOOOOOO',
  'OOOOnnkknnOOOOOO',
  'OOOOnnnnnnOOOOOO',
  'OOOOOnnnnOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

/** Field-lab tesla coil. Reads as the noisy corner where Bash work happens. */
// prettier-ignore
const COIL: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OOOOOOaaOOOOOOOO',
  'OOOOOaCCaOOOOOOO',
  'OOOOaCaaCaOOOOOO',
  'OOOOOaCCaOOOOOOO',
  'OOOOOOaaOOOOOOOO',
  'OOOOOmmmmOOOOOOO',
  'OOOOmMMMMmOOOOOO',
  'OOOOmMccMmOOOOOO',
  'OOOOmMCCMmOOOOOO',
  'OOOOmMccMmOOOOOO',
  'OOOOmMMMMmOOOOOO',
  'OOOmmmmmmmmOOOOO',
  'OOmmMMMMMMmmOOOO',
  'OOmmmmmmmmmmOOOO',
  'OOOOOOOOOOOOOOOO',
];

/** Specimen tank: glass cylinder with lit water. */
// prettier-ignore
const TANK: Grid = [
  'OOOOmmmmmmmmOOOO',
  'OOOmMMMMMMMMmOOO',
  'OOOmzZZZZZZzmOOO',
  'OOOmZZaaaaZZmOOO',
  'OOOmZaZZZZaZmOOO',
  'OOOmZaZCCZaZmOOO',
  'OOOmZaZCCZaZmOOO',
  'OOOmZaZZZZaZmOOO',
  'OOOmZZaaaaZZmOOO',
  'OOOmzZZZZZZzmOOO',
  'OOOmzzzzzzzzmOOO',
  'OOOmMMMMMMMMmOOO',
  'OOOmmmmmmmmmmOOO',
  'OOmmMMMMMMMMmmOO',
  'OOmmmmmmmmmmmmOO',
  'OOOOOOOOOOOOOOOO',
];

/**
 * Chalkboard on a wooden easel, based on the FRLG classroom prop style.
 *
 * Face: warm cream/ivory board (q) in a dark wood frame (k), with a lighter
 * wood inner bevel (n). Bottom tray holds stacked books (b/y/r colours) and
 * an eraser. Wooden A-frame legs taper outward beneath the tray.
 *
 * The dynamic blue PointLight above it in LabRenderer makes it glow when an
 * orchestrator run is active — the cream face picks up the colour nicely.
 */
// prettier-ignore
const CHALKBOARD_SIDE: Grid = [
  'kkkkkkkkkkkkkkkk', // top frame bar
  'knqqqqqqqqqqqnkO', // k=dark wood frame, n=inner bevel, q=cream face
  'knqqqqqqqqqqqnkO',
  'knqqqqqqqqqqqnkO',
  'knqqqqqqqqqqqnkO',
  'knqqqqqqqqqqqnkO',
  'knqqqqqqqqqqqnkO',
  'knnnnnnnnnnnnkOO', // bottom inner frame
  'kkkkkkkkkkkkkOOO', // bottom outer frame / tray back
  'kbBynrrkkkkkOOOO', // tray: blue book, yellow book, red book, eraser(r)
  'kkkkkkkkkkkkOOOO', // tray base
  'OOnkOOOOOOnkOOO.', // easel legs (n+k = wood pair)
  'OOnkOOOOOOnkOOO.',
  'OO.nkOOOOnkOOO..',
  'OO..nkkkknOOO...',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const CHALKBOARD_TOP: Grid = [
  'kkkkkkkkkkkkkkkk',
  'knnnnnnnnnnnnnnk', // top surface of wooden frame
  'knnnnnnnnnnnnnnk',
  'kkkkkkkkkkkkkkkk',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const PARTITION: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OwwbBbBbBbBbBwwO',
  'OwwbBbBbBbBbBwwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OMMMMMMMMMMMMMMO',
  'OwwwwwwwwwwwwwwO',
  'OwwwwwwwwwwwwwwO',
  'OOOOOOOOOOOOOOOO',
];

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

let cache: Partial<Record<TileKind, TileMaterialSet>> | null = null;

/** Built lazily: `document` only exists in the browser. */
export function getLabTileTextures(): Partial<Record<TileKind, TileMaterialSet>> {
  if (cache) return cache;

  const makeTexture = (grid: Grid): THREE.CanvasTexture =>
    makeTileTexture(grid, PALETTE);

  const floor = makeTexture(FLOOR);
  const mat = makeTexture(MAT);
  const wallSide = makeTexture(WALL_SIDE);
  const wallTop = makeTexture(WALL_TOP);
  const shelf = makeTexture(BOOKSHELF);
  const shelfTop = makeTexture(BOOKSHELF_TOP);
  const machine = makeTexture(MACHINE);
  const machineTop = makeTexture(MACHINE_TOP);
  const desk = makeTexture(DESK);
  const deskTop = makeTexture(DESK_TOP);
  const monitor = makeTexture(MONITOR);
  const tableTop = makeTexture(BALLTABLE_TOP);
  const tableSide = makeTexture(BALLTABLE_SIDE);
  const storage = makeTexture(STORAGE);
  const plant = makeTexture(PLANT);
  const coil = makeTexture(COIL);
  const tank = makeTexture(TANK);
  const partition = makeTexture(PARTITION);
  const chalkboardSide = makeTexture(CHALKBOARD_SIDE);
  const chalkboardTop = makeTexture(CHALKBOARD_TOP);

  cache = {
    void: { side: floor, top: floor },
    floor: { side: floor, top: floor },
    mat: { side: floor, top: mat },
    door: { side: floor, top: mat },
    wall: { side: wallSide, top: wallTop },
    partition: { side: partition, top: wallTop },
    bookshelf: { side: shelf, top: shelfTop },
    machine: { side: machine, top: machineTop },
    desk: { side: desk, top: deskTop },
    monitor: { side: monitor, top: machineTop },
    balltable: { side: tableSide, top: tableTop },
    storage: { side: storage, top: machineTop },
    plant: { side: plant, top: plant },
    coil: { side: coil, top: machineTop },
    tank: { side: tank, top: tank },
    chalkboard: { side: chalkboardSide, top: chalkboardTop },
  };

  return cache;
}

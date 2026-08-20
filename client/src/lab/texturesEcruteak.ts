import { makeTileTexture, type Grid } from './textures.js';
import type { TileKind, TileMaterialSet } from './maps/types.js';

/**
 * Ecruteak City, drawn the same way Oak's lab is: 16x16 character grids painted
 * at runtime against a palette, so the repo carries no ripped ROM art.
 *
 * The first version of this file drew *one* facade and recoloured it for every
 * building, which is why the town read as copy-paste. It doesn't any more: the
 * MART has its awning and shop window, the CENTER its Poke Ball emblem, the GYM
 * its timber and banners, the DANCE THEATRE its lattice. `recolour` still
 * exists, but now only for things that genuinely are the same object in another
 * colour - the tiled roofs and the two canopies.
 */

/** Shared base. Building and foliage colours are overridden per variant. */
const PALETTE: Record<string, string> = {
  g: '#6fbf5e', // grass
  G: '#4f9f4c', // grass shade
  '.': '#c9a97e', // dirt path
  ',': '#b4926a', // dirt path shade
  ';': '#9a7b57', // dirt path scuff
  o: '#6b5a45', // warm outline
  O: '#3d2c22', // deep outline

  // cut stone paving, for the squares
  a: '#cfc9bb',
  c: '#b9b3a4',
  d: '#9c9587',

  // roof — overridden per building
  r: '#d97a3c',
  R: '#b85c28',
  q: '#8f421a',

  // wall — overridden per building
  w: '#e8dcc4',
  W: '#cfc0a4',
  n: '#5a4436',
  N: '#3f2f24',
  k: '#2a2a35', // window / shutter dark

  // foliage — overridden for the autumn canopy
  t: '#5aa356',
  T: '#3f8046',
  u: '#2f6b34',

  e: '#c0392b', // vermilion
  E: '#8f2418', // vermilion dark
  h: '#f2c14e', // gold trim
  H: '#b8892c', // gold trim dark
  v: '#7fd0e8', // glazing
  V: '#3f8fb0', // glazing shade
  x: '#e05050', // Poke Ball red
  z: '#f7f7f2', // enamel white
  Z: '#2b6cb0', // MART blue
  s: '#9aa0a0', // stone
  S: '#767c7c', // stone shade
  y: '#ffd98a', // lantern light
  Y: '#f2b23c', // lantern flame
  b: '#c9a86a', // bamboo
  B: '#96794a', // bamboo shade
  f: '#f2f4f5', // signboard paper
  i: '#8fd4ee', // water highlight
  j: '#4f9fd0', // water
  J: '#2f6f9f', // water deep
  p: '#e0708a', // flower pink
  P: '#f8d24a', // flower yellow
};

const recolour = (over: Record<string, string>): Record<string, string> => ({
  ...PALETTE,
  ...over,
});

/** Roof tiles, light / mid / ridge. */
const roofOf = (r: string, R: string, q: string) => recolour({ r, R, q });
/** Building facade: plaster light / shade, timber, timber dark. */
const wallOf = (w: string, W: string, n: string, N: string) =>
  recolour({ w, W, n, N });

/* ------------------------------------------------------------------ */
/* Ground                                                              */
/* ------------------------------------------------------------------ */

// prettier-ignore
const GRASS: Grid = [
  'gggggggggggggggg',
  'ggGgggggggGggggg',
  'gggggggggggggggg',
  'gggggGgggggggggg',
  'gggggggggggggGgg',
  'gGgggggggggggggg',
  'gggggggggGgggggg',
  'gggggggggggggggg',
  'ggggGggggggggggg',
  'gggggggggggGgggg',
  'gggggggggggggggg',
  'ggGgggggggggggGg',
  'ggggggggGggggggg',
  'gggggggggggggggg',
  'gggggGggggggggGg',
  'gggggggggggggggg',
];

/** Beaten dirt, the way every street in the town is surfaced. */
// prettier-ignore
const PATH: Grid = [
  ',,,,,,,,,,,,,,,,',
  ',..............;',
  ',..;;..........;',
  ',..............;',
  ',.........;;...;',
  ',..............;',
  ',.;;...........;',
  ',..............;',
  ',..........;;..;',
  ',..............;',
  ',...;;.........;',
  ',..............;',
  ',..............;',
  ',.......;;.....;',
  ',..............;',
  ';;;;;;;;;;;;;;;;',
];

/** Cut stone: the fountain square and the square in the middle of town. */
// prettier-ignore
const PLAZA: Grid = [
  'dddddddddddddddd',
  'daaaaaaadaaaaaaa',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'daaaaaaadaaaaaaa',
  'dddddddddddddddd',
  'daaaaaaadaaaaaaa',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'dacccccadaccccca',
  'daaaaaaadaaaaaaa',
];

// prettier-ignore
const FLOWERBED: Grid = [
  'gggggggggggggggg',
  'ggggpgggggggPggg',
  'gggpppgggggPPPgg',
  'ggggpgggggggPggg',
  'gggggggggggggggg',
  'gggggggggggggggg',
  'ggGggggggggggGgg',
  'gggggggggggggggg',
  'ggggggggPggggggg',
  'gggggggPPPgggggg',
  'ggggggggPggggggg',
  'gggggggggggggggg',
  'gggpggggggggpggg',
  'ggpppgggggggpggg',
  'gggpgggggggppggg',
  'gggggggggggggggg',
];

/**
 * The water around the fountain. Flat, not walkable, and the one texture on the
 * map that is scrolled every frame rather than sitting still - see the water
 * animator in `buildRoom`.
 */
// prettier-ignore
const WATER: Grid = [
  'jjjjjjjjjjjjjjjj',
  'jjjjiijjjjjjjjjj',
  'jjjjjjjjjjjiijjj',
  'jjjjjjjjjjjjjjjj',
  'jjJjjjjjjjjjjjjj',
  'jjjjjjjjiijjjjjj',
  'jjjjjjjjjjjjjjjj',
  'jjjjjjjjjjjjjjJj',
  'jiijjjjjjjjjjjjj',
  'jjjjjjjjjjjjjjjj',
  'jjjjjjjjjiijjjjj',
  'jjjjjjjjjjjjjjjj',
  'jjJjjjjjjjjjjjjj',
  'jjjjiijjjjjjjjjj',
  'jjjjjjjjjjjjjjjj',
  'jjjjjjjjjjjjjjjj',
];

/* ------------------------------------------------------------------ */
/* Scenery                                                             */
/* ------------------------------------------------------------------ */

/** One canopy, recoloured green for the border and rust for the north-east. */
// prettier-ignore
const TREE: Grid = [
  'OOOOOttttttOOOOO',
  'OOOttttttttttOOO',
  'OOttttTTttttttOO',
  'OttttttttttttttO',
  'OtTtttttttttTttO',
  'OttttttttttttttO',
  'OttTtttttttttTtO',
  'OttttttttttttttO',
  'OOttttuuuuttttOO',
  'OOOttuuuuuuttOOO',
  'OOOOOOnnnnOOOOOO',
  'OOOOOOnNNnOOOOOO',
  'OOOOOOnNNnOOOOOO',
  'OOOOOOnNNnOOOOOO',
  'OOOOOnnnnnnOOOOO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const TREE_TOP: Grid = [
  'OOOOOttttttOOOOO',
  'OOOttttttttttOOO',
  'OOttttttttttttOO',
  'OtttttTTTTtttttO',
  'OttttTTttTTttttO',
  'OtttTTttttTTtttO',
  'OttTTttttttTTttO',
  'OttTTttttttTTttO',
  'OtttTTttttTTtttO',
  'OttttTTttTTttttO',
  'OtttttTTTTtttttO',
  'OOttttttttttttOO',
  'OOOttttttttttOOO',
  'OOOOOttttttOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

/** The clipped round shrubs dotted between the town's buildings. */
// prettier-ignore
const BUSH: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OOOOOttttttOOOOO',
  'OOOttttttttttOOO',
  'OOtttTTttTTtttOO',
  'OttttttttttttttO',
  'OttTttttttttTttO',
  'OttttttttttttttO',
  'OOttttttttttttOO',
  'OOOttttttttttOOO',
  'OOOOOttttttOOOOO',
  'OOOOOOnnnnOOOOOO',
  'OOOOOOnNNnOOOOOO',
  'OOOOOnnnnnnOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const ROCK: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OOOOOOssssOOOOOO',
  'OOOOOssssssOOOOO',
  'OOOOsssSSssssOOO',
  'OOOssssSSsssssOO',
  'OOOsssssssssssOO',
  'OOsssssSSSssssOO',
  'OOssssSSSSSsssOO',
  'OOsssssSSSssssOO',
  'OOOsssssssssssOO',
  'OOOOsssssssssOOO',
  'OOOOOsssssssOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

/** The bamboo palisade around the Burned Tower's yard. */
// prettier-ignore
const FENCE: Grid = [
  'OOOOOOOOOOOOOOOO',
  'ObbObbObbObbObbO',
  'ObBObBObBObBObBO',
  'ObbObbObbObbObbO',
  'OBBOBBOBBOBBOBBO',
  'ObbObbObbObbObbO',
  'ObBObBObBObBObBO',
  'ObbObbObbObbObbO',
  'OBBOBBOBBOBBOBBO',
  'ObbObbObbObbObbO',
  'ObBObBObBObBObBO',
  'ObbObbObbObbObbO',
  'OBBOBBOBBOBBOBBO',
  'ObbObbObbObbObbO',
  'ObBObBObBObBObBO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const FENCE_TOP: Grid = [
  'OOOOOOOOOOOOOOOO',
  'ObbObbObbObbObbO',
  'OBBOBBOBBOBBOBBO',
  'ObbObbObbObbObbO',
  'OOOOOOOOOOOOOOOO',
  'ObbObbObbObbObbO',
  'OBBOBBOBBOBBOBBO',
  'ObbObbObbObbObbO',
  'OOOOOOOOOOOOOOOO',
  'ObbObbObbObbObbO',
  'OBBOBBOBBOBBOBBO',
  'ObbObbObbObbObbO',
  'OOOOOOOOOOOOOOOO',
  'ObbObbObbObbObbO',
  'OBBOBBOBBOBBOBBO',
  'OOOOOOOOOOOOOOOO',
];

/** The vermilion gate at the southern exit. */
// prettier-ignore
const TORII: Grid = [
  'eeeeeeeeeeeeeeee',
  'EEEEEEEEEEEEEEEE',
  'OOOOOOOOOOOOOOOO',
  'eeeeeeeeeeeeeeee',
  'EEEEEEEEEEEEEEEE',
  'OOOOOOOOOOOOOOOO',
  'OOOOOeeeeeeOOOOO',
  'OOOOOeEEEEeOOOOO',
  'OOOOOeEEEEeOOOOO',
  'OOOOOeEEEEeOOOOO',
  'OOOOOeEEEEeOOOOO',
  'OOOOOeEEEEeOOOOO',
  'OOOOOeEEEEeOOOOO',
  'OOOOOeeeeeeOOOOO',
  'OOOOOSSSSSSOOOOO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const TORII_TOP: Grid = [
  'EEEEEEEEEEEEEEEE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EeeeeeeeeeeeeeeE',
  'EEEEEEEEEEEEEEEE',
];

/** The white noticeboards standing at the street corners. */
// prettier-ignore
const SIGN: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OnnnnnnnnnnnnnnO',
  'OnffffffffffffnO',
  'OnfNNNNNNNNfffnO',
  'OnffffffffffffnO',
  'OnfNNNNNNNNNNfnO',
  'OnffffffffffffnO',
  'OnfNNNNNNfffffnO',
  'OnffffffffffffnO',
  'OnnnnnnnnnnnnnnO',
  'OOOOOOnnnnOOOOOO',
  'OOOOOOnNNnOOOOOO',
  'OOOOOOnNNnOOOOOO',
  'OOOOOOnNNnOOOOOO',
  'OOOOOnnnnnnOOOOO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const SIGN_TOP: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OnnnnnnnnnnnnnnO',
  'OnNNNNNNNNNNNNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNnnnnnnnnnnNnO',
  'OnNNNNNNNNNNNNnO',
  'OnnnnnnnnnnnnnnO',
  'OOOOOOOOOOOOOOOO',
];

/** Stone lantern. The only thing in the city that emits light. */
// prettier-ignore
const LANTERN: Grid = [
  'OOOOOssssssOOOOO',
  'OOOOssssssssOOOO',
  'OOOOsSSSSSSsOOOO',
  'OOOOOssssssOOOOO',
  'OOOOOsyyyysOOOOO',
  'OOOOOsyYYysOOOOO',
  'OOOOOsyYYysOOOOO',
  'OOOOOsyyyysOOOOO',
  'OOOOOssssssOOOOO',
  'OOOOsSSSSSSsOOOO',
  'OOOOOssssssOOOOO',
  'OOOOOOssssOOOOOO',
  'OOOOOOsSSsOOOOOO',
  'OOOOOOssssOOOOOO',
  'OOOOOssssssOOOOO',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const LANTERN_TOP: Grid = [
  'OOOOOOOOOOOOOOOO',
  'OOOOssssssssOOOO',
  'OOOsssssssssssOO',
  'OOsssSSSSSSsssOO',
  'OOssSSSSSSSSssOO',
  'OOssSSSSSSSSssOO',
  'OOssSSSSSSSSssOO',
  'OOssSSSSSSSSssOO',
  'OOssSSSSSSSSssOO',
  'OOssSSSSSSSSssOO',
  'OOsssSSSSSSsssOO',
  'OOsssssssssssOOO',
  'OOOOssssssssOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

/* ------------------------------------------------------------------ */
/* The fountain                                                        */
/* ------------------------------------------------------------------ */

/** The basin wall: dressed stone courses. */
// prettier-ignore
const FOUNTAIN: Grid = [
  'ssssssssssssssss',
  'sSSsSSSsSSSsSSSs',
  'ssssssssssssssss',
  'sSSSsSSSsSSSsSSs',
  'ssssssssssssssss',
  'sSSsSSSsSSSsSSSs',
  'ssssssssssssssss',
  'sSSSsSSSsSSSsSSs',
  'ssssssssssssssss',
  'sSSsSSSsSSSsSSSs',
  'ssssssssssssssss',
  'sSSSsSSSsSSSsSSs',
  'ssssssssssssssss',
  'SSSSSSSSSSSSSSSS',
  'OOOOOOOOOOOOOOOO',
  'OOOOOOOOOOOOOOOO',
];

/** Looking down into the basin: a stone rim and the water it holds. */
// prettier-ignore
const FOUNTAIN_TOP: Grid = [
  'ssssssssssssssss',
  'sSSSSSSSSSSSSSSs',
  'sSjjjjjjjjjjjjSs',
  'sSjjjjiijjjjjjSs',
  'sSjjjjjjjjjjjjSs',
  'sSjjjjjjjjiijjSs',
  'sSjjjjjJJjjjjjSs',
  'sSjjjjJJJJjjjjSs',
  'sSjjjjJJJJjjjjSs',
  'sSjjjjjJJjjjjjSs',
  'sSjjiijjjjjjjjSs',
  'sSjjjjjjjjjjjjSs',
  'sSjjjjjjjjiijjSs',
  'sSjjjjjjjjjjjjSs',
  'sSSSSSSSSSSSSSSs',
  'ssssssssssssssss',
];

/* ------------------------------------------------------------------ */
/* Buildings                                                           */
/* ------------------------------------------------------------------ */

/**
 * A house: plaster panels between dark timber posts, shuttered windows above, a
 * boarded base below. The only facade still shared between buildings, because
 * the houses genuinely are the same house.
 */
// prettier-ignore
const WALL: Grid = [
  'NNNNNNNNNNNNNNNN',
  'NwwwwwwwwwwwwwwN',
  'NwwwwwwwwwwwwwwN',
  'NwNNNNNwwNNNNNwN',
  'NwNkkkNwwNkkkNwN',
  'NwNkkkNwwNkkkNwN',
  'NwNNNNNwwNNNNNwN',
  'NwwwwwwwwwwwwwwN',
  'NNNNNNNNNNNNNNNN',
  'NwwwwwwwwwwwwwwN',
  'NwwWWwwwwwwWWwwN',
  'NwwwwwwwwwwwwwwN',
  'NwwwwwwwwwwwwwwN',
  'NnnnnnnnnnnnnnnN',
  'NNNNNNNNNNNNNNNN',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const WALL_TOP: Grid = [
  'NNNNNNNNNNNNNNNN',
  'NnnnnnnnnnnnnnnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnwwwwwwwwwwwwnN',
  'NnnnnnnnnnnnnnnN',
  'NNNNNNNNNNNNNNNN',
  'OOOOOOOOOOOOOOOO',
];

/**
 * POKeMON MART, as a window bay.
 *
 * Layered the way the games draw it and the first pass did not: a coloured
 * fascia under the roof, a white wall with one deep display window, and the
 * same colour again as a plinth along the ground. The building reads as
 * something built in courses rather than as a painted slab.
 */
// prettier-ignore
const WALL_MART: Grid = [
  'OOOOOOOOOOOOOOOO',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'qqqqqqqqqqqqqqqq',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wNNNNNNNNNNNNNNw',
  'wNvvvvvvvvvvvvNw',
  'wNvvvvVvvVvvvvNw',
  'wNvvvvvvvvvvvvNw',
  'wNNNNNNNNNNNNNNw',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'QQQQQQQQQQQQQQQQ',
  'qqqqqqqqqqqqqqqq',
  'OOOOOOOOOOOOOOOO',
];

/**
 * The MART's entrance, left half: the raised parapet carrying the blue disc,
 * and the left leaf of the sliding door. Pairs with the right half below - the
 * door frame is drawn on the outer edge of each, so the opening between them
 * is continuous across the tile boundary.
 */
// prettier-ignore
const WALL_MART_DOOR_L: Grid = [
  'OOOOOOOOOOOOOOOO',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQzzzzQQQQQQQ',
  'QQQQzzzzzzQQQQQQ',
  'QQQQzzZZzzQQQQQQ',
  'QQQQzzZZzzQQQQQQ',
  'QQQQzzzzzzQQQQQQ',
  'QQQQQzzzzQQQQQQQ',
  'qqqqqqqqqqqqqqqq',
  'wwwwwwNNNNNNNNNN',
  'wwwwwwNvvvvvvvvv',
  'wwwwwwNvvvvvvvvv',
  'wwwwwwNvvvvvvvvv',
  'wwwwwwNvvvvvvvvv',
  'QQQQQQNvvvvvvvvv',
  'OOOOOOOOOOOOOOOO',
];

/** The MART's entrance, right half. */
// prettier-ignore
const WALL_MART_DOOR_R: Grid = [
  'OOOOOOOOOOOOOOOO',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'qqqqqqqqqqqqqqqq',
  'NNNNNNNNNwwwwwww',
  'vvvvvvvvNwwwwwww',
  'vvvvvvvvNwwwwwww',
  'vvvvvvvvNwwwwwww',
  'vvvvvvvvNwwwwwww',
  'vvvvvvvvNwwwwQQQ',
  'OOOOOOOOOOOOOOOO',
];

/**
 * POKeMON CENTER, as a window bay: the same courses as the MART in its own
 * colours - red fascia, white wall, red plinth.
 */
// prettier-ignore
const WALL_CENTER: Grid = [
  'OOOOOOOOOOOOOOOO',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'qqqqqqqqqqqqqqqq',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wNNNNNNNNNNNNNNw',
  'wNvvvvvvvvvvvvNw',
  'wNvvvvVvvVvvvvNw',
  'wNvvvvvvvvvvvvNw',
  'wNNNNNNNNNNNNNNw',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'QQQQQQQQQQQQQQQQ',
  'qqqqqqqqqqqqqqqq',
  'OOOOOOOOOOOOOOOO',
];

/**
 * The CENTER's entrance, left half.
 *
 * The arch is the whole point of this building's front, and an arch is not a
 * repeating unit: the two halves curve toward each other and meet on the tile
 * boundary, giving one opening two tiles wide with the white ring around it
 * and the glazed doors set back underneath.
 */
// prettier-ignore
const WALL_CENTER_DOOR_L: Grid = [
  'OOOOOOOOOOOOOOOO',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQwwww',
  'QQQQQQQQQwwwwwww',
  'QQQQQQQwwwwwwwww',
  'QQQQQQwwwwwwwwww',
  'QQQQQwwwwwwNNNNN',
  'QQQQwwwwwNNNNNNN',
  'QQQwwwwNNNNNNNNN',
  'wwwwwwNNNNNNNNNN',
  'wwwwwNNNNNNNNNNN',
  'wwwwwNvvvvvvvvvv',
  'wwwwwNvvvvvvvvvv',
  'QQQQQNvvvvvvvvvv',
  'OOOOOOOOOOOOOOOO',
];

/** The CENTER's entrance, right half: the arch, mirrored. */
// prettier-ignore
const WALL_CENTER_DOOR_R: Grid = [
  'OOOOOOOOOOOOOOOO',
  'QQQQQQQQQQQQQQQQ',
  'QQQQQQQQQQQQQQQQ',
  'wwwwQQQQQQQQQQQQ',
  'wwwwwwwQQQQQQQQQ',
  'wwwwwwwwwQQQQQQQ',
  'wwwwwwwwwwQQQQQQ',
  'NNNNNwwwwwwQQQQQ',
  'NNNNNNNwwwwwQQQQ',
  'NNNNNNNNNwwwwQQQ',
  'NNNNNNNNNNwwwwww',
  'NNNNNNNNNNNwwwww',
  'vvvvvvvvvvNwwwww',
  'vvvvvvvvvvNwwwww',
  'vvvvvvvvvvNwwwQQ',
  'OOOOOOOOOOOOOOOO',
];

/**
 * ECRUTEAK GYM, as a wall bay: timber posts and lintels around shoji panels,
 * on a boarded base. Drawn full height rather than as repeated storeys, so the
 * lattice lines up with the entrance beside it.
 */
// prettier-ignore
const WALL_GYM: Grid = [
  'NNNNNNNNNNNNNNNN',
  'NnnnnnnnnnnnnnnN',
  'NNNNNNNNNNNNNNNN',
  'NnwwwwNwwNwwwwnN',
  'NnwwwwNwwNwwwwnN',
  'NnNNNNNNNNNNNNnN',
  'NnwwwwNwwNwwwwnN',
  'NnwwwwNwwNwwwwnN',
  'NnNNNNNNNNNNNNnN',
  'NnwwwwNwwNwwwwnN',
  'NnwwwwNwwNwwwwnN',
  'NnnnnnnnnnnnnnnN',
  'NkkkkkkkkkkkkkkN',
  'NkkkkkkkkkkkkkkN',
  'NNNNNNNNNNNNNNNN',
  'OOOOOOOOOOOOOOOO',
];

/**
 * The GYM's entrance: a gold beam, a hanging lantern to each side, and the
 * noren curtain over an unlit doorway. This is the one place in town that is
 * meant to look like you should not walk in.
 */
// prettier-ignore
const WALL_GYM_DOOR: Grid = [
  'NNNNNNNNNNNNNNNN',
  'NhhhhhhhhhhhhhhN',
  'NHHHHHHHHHHHHHHN',
  'NnyynnnnnnnnyynN',
  'NnyYynnnnnnyYynN',
  'NnyynnnnnnnnyynN',
  'NnnnnnnnnnnnnnnN',
  'NNNNNNNNNNNNNNNN',
  'NeeeeeeeeeeeeeeN',
  'NeEeeeEEEEeeeEeN',
  'NeeeeeeeeeeeeeeN',
  'NeeeeeeeeeeeeeeN',
  'NkkkkkkkkkkkkkkN',
  'NkkkkkkkkkkkkkkN',
  'NNNNNNNNNNNNNNNN',
  'OOOOOOOOOOOOOOOO',
];

/** DANCE THEATRE: a blue fascia over lattice windows and a glazed entrance. */
// prettier-ignore
const WALL_THEATRE: Grid = [
  'NNNNNNNNNNNNNNNN',
  'NwwwwwwwwwwwwwwN',
  'NwZZZZZZZZZZZZwN',
  'NwwwwwwwwwwwwwwN',
  'NwNvNvNwwNvNvNwN',
  'NwNvNvNwwNvNvNwN',
  'NwNNNNNwwNNNNNwN',
  'NwwwwwwwwwwwwwwN',
  'NwwwwwwwwwwwwwwN',
  'NwwNNNNNNNNNNwwN',
  'NwwNvvvvvvvvNwwN',
  'NwwNvVVVVVVvNwwN',
  'NwwNvvvvvvvvNwwN',
  'NwwNvvvvvvvvNwwN',
  'NNNNNNNNNNNNNNNN',
  'OOOOOOOOOOOOOOOO',
];

/**
 * The tiled roof every building in Johto wears, ridged every four rows and
 * finished with an upturned eave. Recoloured per building.
 */
// prettier-ignore
const ROOF: Grid = [
  'qqqqqqqqqqqqqqqq',
  'rrrrrrrrrrrrrrrr',
  'rRrRrRrRrRrRrRrR',
  'rrrrrrrrrrrrrrrr',
  'qqqqqqqqqqqqqqqq',
  'rrrrrrrrrrrrrrrr',
  'rRrRrRrRrRrRrRrR',
  'rrrrrrrrrrrrrrrr',
  'qqqqqqqqqqqqqqqq',
  'rrrrrrrrrrrrrrrr',
  'rRrRrRrRrRrRrRrR',
  'rrrrrrrrrrrrrrrr',
  'qqqqqqqqqqqqqqqq',
  'NNNNNNNNNNNNNNNN',
  'nnnnnnnnnnnnnnnn',
  'OOOOOOOOOOOOOOOO',
];

/**
 * The flat roof the MART and the CENTER wear instead of Johto tiles.
 *
 * Those two are the only modern buildings in town - everything else is timber
 * and clay - and drawing them with the same tiled pitch was most of why they
 * did not read as themselves. This is a slab seen edge-on: a deep band of the
 * building's colour, the light course that runs round it, and a shadowed
 * underside where it oversails the wall.
 */
// prettier-ignore
const ROOF_SLAB: Grid = [
  'OOOOOOOOOOOOOOOO',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'RRRRRRRRRRRRRRRR',
  'zzzzzzzzzzzzzzzz',
  'zzzzzzzzzzzzzzzz',
  'RRRRRRRRRRRRRRRR',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'RRRRRRRRRRRRRRRR',
  'qqqqqqqqqqqqqqqq',
  'qqqqqqqqqqqqqqqq',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const ROOF_TOP: Grid = [
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrRrrrrrrrrrrRrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrRrrrrrrrrrrRrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrRrrrrrrrrrrRrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
];

/**
 * The flat roof of the MART and the CENTER, seen from above.
 *
 * The same courses as `ROOF_SLAB`, so the light band running round the
 * building carries over the edge and across the top. Deliberately banded
 * rather than emblemed: this grid is repeated over the whole roof footprint,
 * and the Poke Ball that used to be here was drawn sixteen times.
 */
// prettier-ignore
const ROOF_SLAB_TOP: Grid = [
  'qqqqqqqqqqqqqqqq',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'RRRRRRRRRRRRRRRR',
  'zzzzzzzzzzzzzzzz',
  'zzzzzzzzzzzzzzzz',
  'RRRRRRRRRRRRRRRR',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrr',
  'RRRRRRRRRRRRRRRR',
  'qqqqqqqqqqqqqqqq',
];

/** The GYM's roof, ridged in gold along its whole length. */
// prettier-ignore
const ROOF_TOP_GYM: Grid = [
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrRrrrrrrrrrrRrq',
  'qrrrrrrrrrrrrrrq',
  'qHHHHHHHHHHHHHHq',
  'qhhhhhhhhhhhhhhq',
  'qHHHHHHHHHHHHHHq',
  'qrrrrrrrrrrrrrrq',
  'qrRrrrrrrrrrrRrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
  'qqqqqqqqqqqqqqqq',
  'qqqqqqqqqqqqqqqq',
];

/** The Bell Tower gate, whose roof carries a gold ridge ornament. */
// prettier-ignore
const ROOF_TOP_GATE: Grid = [
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrRrrrrrrrrrrRrq',
  'qrrrrrrrrrrrrrrq',
  'qrrrrYYYYYYrrrrq',
  'qrrrYyyyyyyYrrrq',
  'qrrrYyYYYYyYrrrq',
  'qrrrYyYYYYyYrrrq',
  'qrrrYyyyyyyYrrrq',
  'qrrrrYYYYYYrrrrq',
  'qrrrrrrrrrrrrrrq',
  'qrRrrrrrrrrrrRrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
  'qqqqqqqqqqqqqqqq',
  'qqqqqqqqqqqqqqqq',
];

/** The Burned Tower's hall: charred beams and soot-black gaps. */
// prettier-ignore
const TOWER: Grid = [
  'OOOOOOOOOOOOOOOO',
  'NNNNNNNNNNNNNNNN',
  'NkkkkkkkkkkkkkkN',
  'NkNNNNkkkkNNNNkN',
  'NkNSSNkkkkNSSNkN',
  'NkNNNNkkkkNNNNkN',
  'NkkkkkkkkkkkkkkN',
  'NNNNNNNNNNNNNNNN',
  'NkkkkkkkkkkkkkkN',
  'NkNNNNNNNNNNNNkN',
  'NkNkkkkkkkkkkNkN',
  'NkNNNNNNNNNNNNkN',
  'NkkkkkkkkkkkkkkN',
  'NNNNNNNNNNNNNNNN',
  'nnnnnnnnnnnnnnnn',
  'OOOOOOOOOOOOOOOO',
];

// prettier-ignore
const TOWER_TOP: Grid = [
  'NNNNNNNNNNNNNNNN',
  'NSSSSSSSSSSSSSSN',
  'NSsSsSsSsSsSsSSN',
  'NSSSSSSSSSSSSSSN',
  'NNNNNNNNNNNNNNNN',
  'NSSSSSSSSSSSSSSN',
  'NSsSsSsSsSsSsSSN',
  'NSSSSSSSSSSSSSSN',
  'NNNNNNNNNNNNNNNN',
  'NSSSSSSSSSSSSSSN',
  'NSsSsSsSsSsSsSSN',
  'NSSSSSSSSSSSSSSN',
  'NNNNNNNNNNNNNNNN',
  'NSSSSSSSSSSSSSSN',
  'NSSSSSSSSSSSSSSN',
  'NNNNNNNNNNNNNNNN',
];

/**
 * One storey of the Bell Tower: an eave, a balcony rail, shuttered windows
 * between vermilion posts, and a gold band under the next floor. Repeated up
 * each tier by `sideRepeat`, so a nine-storey tower is nine of these.
 */
// prettier-ignore
const BELL_STOREY: Grid = [
  'qqqqqqqqqqqqqqqq',
  'eeeeeeeeeeeeeeee',
  'EEEEEEEEEEEEEEEE',
  'ewwwwwwwwwwwwwwe',
  'ewwNkkNwwNkkNwwe',
  'ewwNkkNwwNkkNwwe',
  'ewwNNNNwwNNNNwwe',
  'ewwwwwwwwwwwwwwe',
  'ehhhhhhhhhhhhhhe',
  'eHHHHHHHHHHHHHHe',
  'ewwwwwwwwwwwwwwe',
  'ewwwwwwwwwwwwwwe',
  'EEEEEEEEEEEEEEEE',
  'eeeeeeeeeeeeeeee',
  'qqqqqqqqqqqqqqqq',
  'OOOOOOOOOOOOOOOO',
];

/** Looking down on a tier: tiled roof with a gold ridge around the setback. */
// prettier-ignore
const BELL_ROOF_TOP: Grid = [
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrHHHHHHHHHHHHrq',
  'qrHrrrrrrrrrrHrq',
  'qrHrrrrrrrrrrHrq',
  'qrHrrhhhhhhrrHrq',
  'qrHrrhHHHHhrrHrq',
  'qrHrrhHHHHhrrHrq',
  'qrHrrhhhhhhrrHrq',
  'qrHrrrrrrrrrrHrq',
  'qrHrrrrrrrrrrHrq',
  'qrHHHHHHHHHHHHrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
  'qqqqqqqqqqqqqqqq',
  'qqqqqqqqqqqqqqqq',
];

/** The very top: the gold finial the whole tower is built up to. */
// prettier-ignore
const BELL_FINIAL_TOP: Grid = [
  'qqqqqqqqqqqqqqqq',
  'qrrrrrrrrrrrrrrq',
  'qrrHHHHHHHHHHrrq',
  'qrHhhhhhhhhhhHrq',
  'qrHhHHHHHHHHhHrq',
  'qrHhHhhhhhhHhHrq',
  'qrHhHhyyyyhHhHrq',
  'qrHhHhyYYyhHhHrq',
  'qrHhHhyYYyhHhHrq',
  'qrHhHhyyyyhHhHrq',
  'qrHhHhhhhhhHhHrq',
  'qrHhHHHHHHHHhHrq',
  'qrHhhhhhhhhhhHrq',
  'qrrHHHHHHHHHHrrq',
  'qrrrrrrrrrrrrrrq',
  'qqqqqqqqqqqqqqqq',
];

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

/** Roof colours, straight off the reference: light, mid, ridge. */
const ROOF_HOUSE = roofOf('#d97a3c', '#b85c28', '#8f421a'); // terracotta
const ROOF_MART = roofOf('#4f86c6', '#3f6fa8', '#2a4e79'); // MART blue
const ROOF_THEATRE = roofOf('#4a7fc0', '#2f5d99', '#1e3f6b'); // theatre blue
const ROOF_CENTER = roofOf('#d2544e', '#a83a38', '#7a2422'); // CENTER red
const ROOF_GYM = roofOf('#8f6bb0', '#6b4a86', '#4a2f60'); // GYM indigo
const ROOF_SLATE = roofOf('#8a94a8', '#626c80', '#414a5c'); // Burned Tower
const ROOF_GATE = roofOf('#c9603a', '#a04324', '#762d16'); // the gate
const ROOF_BELL = roofOf('#d9683c', '#b04a24', '#7c3116'); // the Bell Tower

const WALL_HOUSE = wallOf('#e8dcc4', '#cfc0a4', '#5a4436', '#3f2f24');
const WALL_MART_C = recolour({
  w: '#f4f7fa', // white wall
  W: '#dae3ea',
  n: '#2b6cb0',
  N: '#1b3f66', // window and door frames
  Q: '#4f86c6', // fascia and plinth
  q: '#2a4e79', // their shadow line
  v: '#9fdcf2', // glazing
  V: '#4f9fc4',
});
const WALL_THEATRE_C = wallOf('#e8eef7', '#cfdaea', '#2f5d99', '#1e3f6b');
const WALL_CENTER_C = recolour({
  w: '#f7f3ee',
  W: '#e2dbd2',
  n: '#a83a38',
  N: '#6b1f1d',
  Q: '#d2544e',
  q: '#8f2c2a',
  v: '#9fdcf2',
  V: '#4f9fc4',
});
const WALL_GYM_C = wallOf('#d8c8a0', '#bfae8a', '#4a3524', '#2b1d13');
const WALL_GATE_C = wallOf('#e8dcc4', '#cfc0a4', '#a33a2a', '#74241a');
const WALL_BELL_C = recolour({
  w: '#f0e6d2',
  W: '#d6c8ac',
  n: '#a33a2a',
  N: '#74241a',
  r: '#d9683c',
  R: '#b04a24',
  q: '#7c3116',
});

/** The border canopy is green; the north-east has turned. */
const FOLIAGE_GREEN = recolour({ t: '#5aa356', T: '#3f8046', u: '#2f6b34' });
const FOLIAGE_AUTUMN = recolour({ t: '#e08a3c', T: '#c4632a', u: '#8f4520' });

let cache: Partial<Record<TileKind, TileMaterialSet>> | null = null;

/** Built lazily: `document` only exists in the browser. */
export function getEcruteakTileTextures(): Partial<Record<TileKind, TileMaterialSet>> {
  if (cache) return cache;

  const tex = makeTileTexture;

  /**
   * A building, as its own facade plus a tiled roof in its own colourway. The
   * roof's *top* grid varies too: that face is what the camera actually sees of
   * a roof, so it is where a building gets its emblem.
   */
  const building = (
    wallGrid: Grid,
    wallPalette: Record<string, string>,
    roofPalette: Record<string, string>,
    roofTop: Grid = ROOF_TOP,
    roofSide: Grid = ROOF,
  ) => ({
    wall: { side: tex(wallGrid, wallPalette), top: tex(WALL_TOP, wallPalette) },
    roof: { side: tex(roofSide, roofPalette), top: tex(roofTop, roofPalette) },
  });

  const grass = tex(GRASS, PALETTE);
  const path = tex(PATH, PALETTE);
  const plaza = tex(PLAZA, PALETTE);
  const flower = tex(FLOWERBED, PALETTE);
  const water = tex(WATER, PALETTE);

  const house = building(WALL, WALL_HOUSE, ROOF_HOUSE);
  const mart = building(WALL_MART, WALL_MART_C, ROOF_MART, ROOF_SLAB_TOP, ROOF_SLAB);

  // The front row of a shopfront is capped in the roof's own material. At this
  // camera pitch that ledge is as visible as the facade beneath it, and plain
  // plaster up there is what made the MART read as a tray of white tiles.
  const martLedge = tex(ROOF_SLAB_TOP, ROOF_MART);
  const centerLedge = tex(ROOF_SLAB_TOP, ROOF_CENTER);
  const theatre = building(WALL_THEATRE, WALL_THEATRE_C, ROOF_THEATRE);
  const center = building(
    WALL_CENTER,
    WALL_CENTER_C,
    ROOF_CENTER,
    ROOF_SLAB_TOP,
    ROOF_SLAB,
  );
  const gym = building(WALL_GYM, WALL_GYM_C, ROOF_GYM, ROOF_TOP_GYM);

  // An entrance bay is the same building - same palette, same top face, so the
  // roofline and the plan view are unbroken - wearing a different facade.
  const entrance = (grid: Grid, palette: Record<string, string>) => ({
    side: tex(grid, palette),
    top: tex(WALL_TOP, palette),
  });
  const gate = building(WALL, WALL_GATE_C, ROOF_GATE, ROOF_TOP_GATE);

  const fence = tex(FENCE, PALETTE);
  const fenceTop = tex(FENCE_TOP, PALETTE);
  const torii = tex(TORII, PALETTE);
  const toriiTop = tex(TORII_TOP, PALETTE);
  const sign = tex(SIGN, PALETTE);
  const signTop = tex(SIGN_TOP, PALETTE);
  const lantern = tex(LANTERN, PALETTE);
  const lanternTop = tex(LANTERN_TOP, PALETTE);
  const rock = tex(ROCK, PALETTE);

  // Every tier of the Bell Tower is the same storey art; only the tops differ,
  // so the setbacks read as roofs and the last one as the finial.
  const bellSide = tex(BELL_STOREY, WALL_BELL_C);
  const bellRoof = tex(BELL_ROOF_TOP, ROOF_BELL);

  cache = {
    void: { side: grass, top: grass },
    grass: { side: grass, top: grass },
    path: { side: path, top: path },
    plaza: { side: plaza, top: plaza },
    flower: { side: flower, top: flower },
    water: { side: water, top: water },

    tree: {
      side: tex(TREE, FOLIAGE_GREEN),
      top: tex(TREE_TOP, FOLIAGE_GREEN),
    },
    autumn: {
      side: tex(TREE, FOLIAGE_AUTUMN),
      top: tex(TREE_TOP, FOLIAGE_AUTUMN),
    },
    bush: {
      side: tex(BUSH, FOLIAGE_GREEN),
      top: tex(TREE_TOP, FOLIAGE_GREEN),
    },
    rock: { side: rock, top: rock },

    house: house.wall,
    roof: house.roof,
    mart: { side: mart.wall.side, top: martLedge },
    martroof: mart.roof,
    martdoorl: { side: tex(WALL_MART_DOOR_L, WALL_MART_C), top: martLedge },
    martdoorr: { side: tex(WALL_MART_DOOR_R, WALL_MART_C), top: martLedge },
    centerdoorl: { side: tex(WALL_CENTER_DOOR_L, WALL_CENTER_C), top: centerLedge },
    centerdoorr: { side: tex(WALL_CENTER_DOOR_R, WALL_CENTER_C), top: centerLedge },
    gymdoor: entrance(WALL_GYM_DOOR, WALL_GYM_C),
    theatre: theatre.wall,
    theatreroof: theatre.roof,
    center: { side: center.wall.side, top: centerLedge },
    centerroof: center.roof,
    gym: gym.wall,
    gymroof: gym.roof,
    gatewall: gate.wall,
    gateroof: gate.roof,

    tower: { side: tex(TOWER, PALETTE), top: tex(TOWER_TOP, PALETTE) },
    slate: { side: tex(ROOF, ROOF_SLATE), top: tex(ROOF_TOP, ROOF_SLATE) },

    belltier1: { side: bellSide, top: bellRoof },
    belltier2: { side: bellSide, top: bellRoof },
    belltier3: { side: bellSide, top: bellRoof },
    belltier4: { side: bellSide, top: tex(BELL_FINIAL_TOP, ROOF_BELL) },

    fountain: { side: tex(FOUNTAIN, PALETTE), top: tex(FOUNTAIN_TOP, PALETTE) },
    fence: { side: fence, top: fenceTop },
    torii: { side: torii, top: toriiTop },
    sign: { side: sign, top: signTop },
    lantern: { side: lantern, top: lanternTop },
  };

  return cache;
}

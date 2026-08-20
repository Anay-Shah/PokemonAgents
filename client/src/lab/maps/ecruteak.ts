import { getEcruteakTileTextures } from '../texturesEcruteak.js';
import type { Npc, TileKind, WorldMap } from './types.js';

/**
 * Ecruteak City, after HeartGold/SoulSilver.
 *
 * The same ASCII authoring as Oak's lab, turned inside out: instead of a room
 * with walls, a forest rings the map and the boundary is trees.
 *
 * The layout follows the games': the Burned Tower walled into its bamboo yard
 * in the north-west, the Bell Tower's gate beside it, open water in the
 * north-east, and the town proper laid out as blocks between wide streets, with
 * the torii at the southern exit.
 *
 * Two things are deliberately different from the first pass at this map:
 *
 * - **It is bigger and emptier.** 44x40 rather than 34x28, three-tile streets
 *   rather than two, six blocks rather than eight, and one building to a block
 *   with grass around it. The old map was the same building copy-pasted into
 *   every gap; the space between things is what makes a town read as a town.
 * - **The towers are the right height.** The Bell Tower is nine storeys, so it
 *   is built as four concentric tiers stepping from 6 to 17 units while a house
 *   is 2 — it breaks the treeline and is visible from every street. The Burned
 *   Tower is the three-storey ruin it should be, not a shed.
 *
 * A roof tile is a separate footprint north of the wall it belongs to, not a
 * second storey. At this camera tilt that reads as the sloped roof standing
 * behind the facade, which is how the originals draw them.
 */

const LEGEND: Record<string, TileKind> = {
  '.': 'grass',
  ',': 'path',
  '-': 'plaza',
  F: 'flower',
  '~': 'water',
  '*': 'fountain',
  T: 'tree',
  A: 'autumn',
  u: 'bush',
  o: 'rock',
  f: 'fence',
  I: 'torii',
  s: 'sign',
  l: 'lantern',

  // the Burned Tower
  b: 'slate',
  B: 'tower',
  // the Bell Tower's gate, then its four tiers
  G: 'gateroof',
  g: 'gatewall',
  '1': 'belltier1',
  '2': 'belltier2',
  '3': 'belltier3',
  '4': 'belltier4',

  // the town
  R: 'roof',
  H: 'house',
  m: 'martroof',
  M: 'mart',
  d: 'theatreroof',
  D: 'theatre',
  c: 'centerroof',
  C: 'center',
  y: 'gymroof',
  Y: 'gym',

  // the middle two tiles of a shopfront, which carry its entrance. The MART's
  // door and the CENTER's arch each span both tiles, so each has a left and a
  // right half rather than one tile drawn twice.
  p: 'martdoorl',
  q: 'martdoorr',
  n: 'centerdoorl',
  v: 'centerdoorr',
  x: 'gymdoor',
};

// prettier-ignore
const ROWS: string[] = [
  'TTTTTTTTTTTTTTTTTTTTTTTTAAAAAAAAAAAAAAAAAAAA', //  0  the forest, already turning rust to the east
  'TTTTTTTTTTTTTTTTTTTTTTTTAAAAAAAAAAAAAAAAAAAA', //  1
  'TTTTTTTTTTTTTTTTTT1111111AAAAAAAAAAAAAAAAAAA', //  2  the BELL TOWER breaks the treeline
  'TTTffffffffffff...1222221................AAA', //  3  the Burned Tower's bamboo palisade
  'TTTf.bbbbbbbb.f...1233321..l-----------l.AAA', //  4  its slate roof | the tiers | the fountain square
  'TTTf.bbbbbbbbof...1234321..------~~-----.AAA', //  5
  'TTTf.bbbbbbbb.f.T.1233321.A--o--~~~~----.AAA', //  6
  'TTTf.BBBBBBBB.f...1222221..----~~~~~~---.AAA', //  7
  'TTTf.BBBBBBBB.f...1111111..----~~**~~---.AAA', //  8  the charred hall | the basin
  'TTTf.BBB,,BBB.f...GGGGGGG..----~~**~~---.AAA', //  9  its doorway
  'TTTf....,,....f...GGGGGGG..-----~~~~--o-.AAA', // 10  the gate at the foot of the tower stairs
  'TTTfo...,,....f..lggg,gggl.------~~-----.AAA', // 11  the gatehouse
  'TTTfffff,,fffff......,.....l-----------l.AAA', // 12  the gap in the palisade
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,AAA', // 13  the north street, three tiles wide
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,AAA', // 14
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,AAA', // 15
  'TTT.s..........,,.l.......F,,.s........F.AAA', // 16
  'TTT..mmmmmmmm..,,.--------.,,..dddddddd..AAA', // 17  POKeMON MART | the square | DANCE THEATRE - roof to the front row
  'TTT..mmmmmmmm..,,.--------.,,..dddddddd..AAA', // 18
  'TTT..mmmmmmmm..,,.--------.,,..DDDDDDDD..TTT', // 19
  'TTT..mmmmmmmm..,,.--------.,,..DDDDDDDD..TTT', // 20
  'TTT..MMMpqMMM..,,.--------.,,..DDD,DDDD..TTT', // 21  the MART's entrance bay
  'TTT.F........u.,,F.......l.,,..........u.TTT', // 22
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,TTT', // 23  the middle street
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,TTT', // 24
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,TTT', // 25
  'TTT.s........l.,,s......u..,,.F........u.TTT', // 26
  'TTT..yyyyyyyy..,,.RRRRRR...,,..cccccccc..TTT', // 27  ECRUTEAK GYM | a house | POKeMON CENTER
  'TTT..yyyyyyyy..,,.RRRRRR.FF,,..cccccccc..TTT', // 28
  'TTT..yyyyyyyy..,,.HHHHHH.FF,,..cccccccc..TTT', // 29
  'TTT..yyyyyyyy..,,.HHHHHH.FF,,..cccccccc..TTT', // 30
  'TTT..YYYxxYYY..,,.HH,HHH...,,..CCCnvCCC..TTT', // 31  the GYM's and the CENTER's
  'TTT.u..........,,..........,,.s..........TTT', // 32
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,TTT', // 33  the south street
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,TTT', // 34
  'TTT,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,TTT', // 35
  'TTT..................,,..................TTT', // 36
  'TTTTTTTTTTTTTTTTTTTTI,,ITTTTTTTTTTTTTTTTTTTT', // 37  out through the torii
  'TTTTTTTTTTTTTTTTTTTTT,,TTTTTTTTTTTTTTTTTTTTT', // 38
  'TTTTTTTTTTTTTTTTTTTTT,,TTTTTTTTTTTTTTTTTTTTT', // 39
];

/**
 * The city's residents.
 *
 * Each one is posted to the building they belong to and stands on the street
 * side of its doorway, so walking up to a place is what introduces it. Their
 * lines are the tutorial: between them they explain the party, the stations,
 * the sleeping and the flying, without a single line of UI chrome.
 */
const NPCS: Npc[] = [
  {
    cast: 'leader',
    tile: [8, 32],
    facing: 'south',
    name: 'GYM LEADER',
    line: 'This is a GHOST gym, so GENGAR trains here whatever its trainer is doing.',
  },
  {
    cast: 'elder',
    tile: [21, 12],
    facing: 'south',
    name: 'TOWER ELDER',
    line: 'Nine storeys of BELL TOWER above us. Only those that can fly may circle it.',
  },
  {
    cast: 'medium',
    tile: [8, 11],
    facing: 'south',
    name: 'TOWER MEDIUM',
    line: 'The BURNED TOWER still smoulders. The fire ones keep its embers alive.',
  },
  {
    cast: 'clerk',
    tile: [8, 22],
    facing: 'south',
    name: 'MART CLERK',
    line: 'Every commit passes over my counter. Business has been brisk today.',
  },
  {
    cast: 'nurse',
    tile: [34, 32],
    facing: 'south',
    name: 'NURSE',
    line: 'New POKéMON are sent out from here. Bring me any that faints on a bad call.',
  },
  {
    cast: 'daisy',
    tile: [19, 19],
    facing: 'south',
    name: 'KIMONO GIRL',
    line: 'Every POKéMON you see is one of your agents at work. Watch them dance.',
  },
  {
    cast: 'daisy',
    tile: [34, 22],
    facing: 'east',
    name: 'DANCER',
    line: 'The ones asleep at their posts are simply waiting their turn.',
  },
];

export const ECRUTEAK: WorldMap = {
  id: 'ecruteak',
  label: 'ECRUTEAK CITY',

  rows: ROWS,
  legend: LEGEND,

  ground: 'grass',
  // Water is flat but not walkable: it is drawn as a quad on the ground rather
  // than a box, and simply left out of `walkable`.
  flats: ['path', 'plaza', 'flower', 'water'],
  walkable: ['grass', 'path', 'plaza', 'flower'],

  heights: {
    tree: 3.0,
    autumn: 3.2,
    bush: 0.8,
    rock: 0.5,
    fence: 1.0,
    sign: 1.1,
    lantern: 1.7,
    torii: 3.6,
    fountain: 0.9,

    // One building to a block, each a different size as well as a different
    // colour - the old map read as copy-paste because they were all identical.
    house: 2.2,
    roof: 3.2,
    mart: 2.4,
    martdoorl: 2.4,
    martdoorr: 2.4,
    martroof: 3.4,
    theatre: 2.8,
    theatreroof: 4.0,
    center: 2.4,
    centerdoorl: 2.4,
    centerdoorr: 2.4,
    centerroof: 3.4,
    gym: 3.0,
    gymdoor: 3.0,
    gymroof: 4.2,

    // The Burned Tower: three storeys, its top one gone.
    tower: 5.0,
    slate: 6.6,

    // The Bell Tower: nine storeys, stepping inward as it rises.
    gatewall: 2.6,
    gateroof: 4.0,
    belltier1: 6.0,
    belltier2: 10.0,
    belltier3: 13.5,
    belltier4: 16.5,
  },
  sideRepeat: {
    // Storeys, not repeats-for-their-own-sake: art that already carries its own
    // divisions turns to mush when repeated, so only the tall pieces are set,
    // each to roughly its height in two-unit storeys.
    tower: 3,
    belltier1: 3,
    belltier2: 5,
    belltier3: 7,
    belltier4: 8,
  },
  emissive: ['lantern'],
  glowColor: {
    lantern: 0xffd98a,
  },

  // The same stations, found in what the city already has.
  activityFurniture: {
    reading: ['sign'],
    editing: ['house'],
    bash: ['tower', 'gym', 'gymdoor'],
    web: ['gatewall'],
    git: ['mart', 'martdoorl', 'martdoorr'],
    spawning: ['center', 'centerdoorl', 'centerdoorr'],
    thinking: ['theatre'],
    // The fountain's own tiles have nothing but water beside them, so idling
    // is hung off the water instead: that puts the slots on the paving all the
    // way round the pool, which is where you would sit anyway.
    idle: ['flower', 'water'],
  },

  /**
   * Where a Pokemon goes because of what it *is*, not what it is doing.
   *
   * The city has real places in it, so this is where the type chart gets to
   * override the work: whatever command Blastoise is running, it runs it in the
   * fountain. Electric, grass, normal and steel are deliberately absent -
   * Pikachu and Venusaur have nowhere in particular to be, so they stay with
   * their work and can turn up anywhere in town.
   */
  typeFurniture: {
    // Blastoise, Lapras, Squirtle, Starmie, Slowpoke: in the fountain pool.
    water: ['water'],
    ice: ['water'],
    // Charmander, Magmar, Ponyta: the tower is still smouldering. Charizard is
    // a fire type too, but it can fly, and flight wins - see `resolveKinds`.
    fire: ['tower'],
    // Gengar, in the darkest building in town. Matched on ghost alone: adding
    // poison here would drag Venusaur in with it, and Venusaur belongs wherever
    // its work is.
    ghost: ['gym', 'gymdoor'],
    // The Machop line, training where you would expect them to train.
    fighting: ['gym', 'gymdoor'],
    // Alakazam, Abra, Drowzee, Mr. Mime: the DANCE THEATRE.
    psychic: ['theatre'],
    /*
     * Charizard, Pidgey, and anything else on the wing: the BELL TOWER, which
     * is the tallest thing for miles and the only landmark here worth a lap.
     *
     * All four tiers, not just the base: the orbit's height comes from the
     * tallest tile of whatever it is posted to, so listing the whole tower is
     * what puts Charizard up at the finial rather than circling its doorstep.
     */
    flying: ['belltier1', 'belltier2', 'belltier3', 'belltier4'],
  },

  /** Charizard, Pidgey and the rest of the wing circle the Bell Tower. */
  allowsFlight: true,

  /**
   * Late autumn, so the forest ringing the town is shedding into it.
   *
   * Gusts roughly every eighteen seconds, give or take a third, each carrying a
   * hundred leaves in one direction. The colours are the autumn canopy's own
   * three, plus the terracotta of the roofs, so what blows through town is
   * visibly the same trees you can see at the edge of the map.
   */
  falling: {
    waveSize: 100,
    waveEvery: 18,
    waveJitter: 0.35,
    ceiling: 14,
    colors: ['#e08a3c', '#c4632a', '#8f4520', '#d9a441'],
  },

  /** On the north street, under the Bell Tower. */
  playerSpawn: [21, 14],

  /** The CHAMPION holds the middle of town, on the open square. */
  championTile: [22, 19],

  // Spread along the streets and the two avenues so the first few trainers land
  // far apart - there is a lot more room to do that in now.
  homeTiles: [
    [6, 14],
    [36, 14],
    [21, 24],
    [6, 24],
    [36, 24],
    [21, 34],
    [6, 34],
    [36, 34],
    [15, 20],
    [15, 30],
    [28, 20],
    [28, 30],
  ],
  npcs: NPCS,

  // Late autumn afternoon: a warm low key light, a cool sky fill, and enough
  // ambient that the shaded side of a roof still reads as terracotta.
  theme: {
    background: '#7ea9c9',
    hemiSky: '#cfe4f5',
    hemiGround: '#8f7a52',
    hemiIntensity: 1.25,
    ambientIntensity: 0.45,
    keyColor: '#ffe6bf',
    keyIntensity: 1.25,
    rimColor: '#a8c8e8',
    rimIntensity: 0.3,
  },

  textures: getEcruteakTileTextures,

  minimapColors: {
    grass: '#6fbf5e',
    path: '#c9a97e',
    plaza: '#b9b3a4',
    flower: '#e0708a',
    water: '#4f9fd0',
    fountain: '#dfe8ee',
    tree: '#3f8046',
    autumn: '#c4632a',
    bush: '#4f9f4c',
    rock: '#9aa0a0',
    fence: '#c9a86a',
    torii: '#c0392b',
    sign: '#f2f4f5',
    lantern: '#ffd98a',
    house: '#e8dcc4',
    roof: '#d97a3c',
    mart: '#dfe6ea',
    martdoorl: '#9fdcf2',
    martdoorr: '#9fdcf2',
    martroof: '#3f6fa8',
    theatre: '#efe4f5',
    theatreroof: '#2f5d99',
    center: '#f5f2ee',
    centerdoorl: '#9fdcf2',
    centerdoorr: '#9fdcf2',
    centerroof: '#a83a38',
    gym: '#d8c8a0',
    gymdoor: '#c0392b',
    gymroof: '#6b4a86',
    tower: '#3f2f24',
    slate: '#626c80',
    gatewall: '#e8dcc4',
    gateroof: '#a04324',
    belltier1: '#c0563a',
    belltier2: '#c0563a',
    belltier3: '#c9603a',
    belltier4: '#d9a441',
  },
};

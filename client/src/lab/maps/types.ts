import type * as THREE from 'three';
import type { Activity, PokemonType } from '@agentshell/shared';
import type { CastId } from '../people.js';
import type { Facing } from '../overworldSprites.js';
import type { FallingLeavesOptions } from '../leaves.js';

/**
 * What a place in PokeLab is made of.
 *
 * A map is authored as ASCII rows plus a legend, exactly as Oak's lab always
 * was - this file just names the parts so there can be more than one of them.
 * Everything downstream (collision, stations, the minimap, the 3D build) reads
 * the active map through `labMap.ts` and needs no knowledge of which one it is.
 */

/** Every tile kind across every map. Each map uses its own subset. */
export type TileKind =
  // shared
  | 'void'
  // Oak's lab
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
  | 'tank'
  | 'chalkboard'
  // Ecruteak City — ground
  | 'grass'
  | 'path'
  /** Cut stone: the squares in front of the buildings and around the fountain. */
  | 'plaza'
  | 'flower'
  | 'water'
  // scenery
  | 'tree'
  | 'autumn'
  | 'bush'
  | 'rock'
  | 'fence'
  | 'torii'
  | 'sign'
  | 'lantern'
  /** The fountain basin. Its tiles get the jet, the ripples and the spray. */
  | 'fountain'
  // buildings, each a wall kind with its own roof kind standing behind it
  | 'house'
  | 'roof'
  | 'mart'
  | 'martroof'
  | 'theatre'
  | 'theatreroof'
  | 'center'
  | 'centerroof'
  /**
   * The entrance bay of a shopfront: the middle tiles of its front wall.
   *
   * A building's facade is one 16x16 grid repeated across every tile of its
   * footprint, which is fine for a house and wrong for a shop - eight identical
   * copies of a door is not a door. Giving the middle tiles their own kind is
   * what lets the MART, the CENTER and the GYM be composed left-to-right:
   * window bays either side, one entrance in the middle.
   *
   * The MART and the CENTER take *two* kinds each, a left half and a right
   * half, because their entrances are one object spanning both tiles - the
   * MART's wide sliding door under its disc, the CENTER's arch. Half an arch
   * repeated twice is two half arches, so each half is drawn separately and
   * they meet on the tile boundary.
   */
  | 'martdoorl'
  | 'martdoorr'
  | 'centerdoorl'
  | 'centerdoorr'
  | 'gymdoor'
  | 'gym'
  | 'gymroof'
  // the Burned Tower: charred hall, slate roof
  | 'tower'
  | 'slate'
  // the gate at the foot of the Bell Tower's stairs
  | 'gatewall'
  | 'gateroof'
  /**
   * The Bell Tower, as four concentric tiers. Each ring stands taller than the
   * one outside it, so the footprint steps inward as it rises and reads as a
   * nine-storey pagoda — the tallest thing in Johto, and by some way the
   * tallest thing on this map.
   */
  | 'belltier1'
  | 'belltier2'
  | 'belltier3'
  | 'belltier4';

export interface TileMaterialSet {
  side: THREE.CanvasTexture;
  top: THREE.CanvasTexture;
}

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
 * Lighting and sky for one map. An indoor lab and an autumn afternoon in Johto
 * want completely different light, and nothing else about them differs.
 */
export interface MapTheme {
  background: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambientIntensity: number;
  keyColor: string;
  keyIntensity: number;
  rimColor: string;
  rimIntensity: number;
}

export interface WorldMap {
  id: string;
  /** Shown in the top bar and on the map-switch button. */
  label: string;

  rows: string[];
  legend: Record<string, TileKind>;

  /** The kind the single large ground plane is textured with. */
  ground: TileKind;
  /**
   * Flat kinds drawn as quads laid on the ground plane rather than as boxes:
   * the lab's entrance mat, Ecruteak's stone paths and flower beds.
   */
  flats: TileKind[];
  /** Kinds a character may stand on. */
  walkable: TileKind[];

  /** How tall each kind stands, in world units. Anything omitted is flat. */
  heights: Partial<Record<TileKind, number>>;
  /**
   * How many times the 16px side texture repeats vertically. Set per kind
   * rather than derived from height, because art that already contains its own
   * divisions (a bookcase, a tiled roof) turns to mush when repeated.
   */
  sideRepeat: Partial<Record<TileKind, number>>;
  /** Kinds that glow: they get a point light and skip the palette clamp. */
  emissive: TileKind[];
  /** Point-light colour for each emissive kind. */
  glowColor: Partial<Record<TileKind, number>>;

  /** Which furniture each kind of work happens at. */
  activityFurniture: Partial<Record<Activity, TileKind[]>>;

  /**
   * Which furniture a *type* is drawn to, when the map wants to place Pokemon
   * by what they are rather than only by what they are doing.
   *
   * Optional, and Oak's lab leaves it out: the lab is one room, so a Blastoise
   * at the bookshelves is no odder than a Blastoise anywhere else. A city has
   * real places in it, and a fire type belongs at the Burned Tower whatever
   * command it happens to be running.
   *
   * A type listed here overrides the activity's station. Types left out - and
   * the ones with nowhere obvious to be, like electric and grass - fall back to
   * the activity, so the "work decides the station" rule still holds for them.
   * Matched against the species' own types in order, primary first.
   */
  typeFurniture?: Partial<Record<PokemonType, TileKind[]>>;

  /**
   * Whether flying types actually fly here.
   *
   * Outdoors they circle their landmark instead of standing at it. Oak's lab
   * leaves this off: it is one room with a ceiling, and a Charizard doing laps
   * of the machines would only look like a bug.
   */
  allowsFlight?: boolean;

  /**
   * Weather, for maps that have a sky.
   *
   * Purely scenery: it changes nothing about what is observed or where anything
   * stands. Left unset - as Oak's lab leaves it - the map has no weather at all
   * and pays nothing for the feature.
   */
  falling?: FallingLeavesOptions;

  playerSpawn: [number, number];
  /**
   * Where the primary session stands, if the map wants it somewhere specific.
   * Falls back to the first of `homeTiles`.
   */
  championTile?: [number, number];
  /** Where trainers stand, in the order they are handed out. */
  homeTiles: Array<[number, number]>;
  npcs: Npc[];

  theme: MapTheme;
  /** Built lazily, on first use, because it needs `document`. */
  textures(): Partial<Record<TileKind, TileMaterialSet>>;
  /** Per-kind minimap colour. Kinds left out are not drawn. */
  minimapColors: Partial<Record<TileKind, string>>;
}

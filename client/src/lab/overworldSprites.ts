import * as THREE from 'three';

/**
 * FireRed/LeafGreen overworld character sheets, from the pret/pokefirered
 * decompilation via `scripts/fetch-sprites.mjs`.
 *
 * Each sheet is a horizontal strip of 16x32 frames following the game's own
 * convention (see `src/data/object_events/object_event_anims.h` upstream):
 *
 *   frame 0 = stand south (front)   walk south: 3, 0, 4, 0
 *   frame 1 = stand north (back)    walk north: 5, 1, 6, 1
 *   frame 2 = stand west  (side)    walk west:  7, 2, 8, 2
 *
 * East reuses the west frames mirrored - the game has no separate east art.
 * Some sheets carry a tenth frame beyond this set, so never assume the frame
 * count is nine; index by the tables below and ignore the remainder.
 */

export type Facing = 'south' | 'north' | 'west' | 'east';

export const FRAME_WIDTH = 16;
export const FRAME_HEIGHT = 32;
/** Sprite aspect ratio, so billboards are never stretched. */
export const PERSON_ASPECT = FRAME_WIDTH / FRAME_HEIGHT;

const STAND_FRAME: Record<Facing, number> = {
  south: 0,
  north: 1,
  west: 2,
  east: 2,
};

const WALK_FRAMES: Record<Facing, number[]> = {
  south: [3, 0, 4, 0],
  north: [5, 1, 6, 1],
  west: [7, 2, 8, 2],
  east: [7, 2, 8, 2],
};

export interface SheetFrame {
  frame: number;
  flip: boolean;
}

/**
 * Which frame to show, and whether to mirror it.
 *
 * `walkPhase` is a step counter that advances with distance travelled rather
 * than with time, so the cadence matches the pace whatever speed the character
 * happens to be moving at. Pass `null` when standing still.
 */
export function frameFor(facing: Facing, walkPhase: number | null): SheetFrame {
  const flip = facing === 'east';
  if (walkPhase === null) return { frame: STAND_FRAME[facing], flip };

  const cycle = WALK_FRAMES[facing];
  const step = Math.floor(walkPhase) % cycle.length;
  return { frame: cycle[(step + cycle.length) % cycle.length], flip };
}

/**
 * The facing to draw for a heading, as seen from the camera.
 *
 * Overworld sprites only exist in four directions, but the camera orbits
 * freely, so the direction is resolved *relative to the camera*: a character
 * walking away from the viewer shows their back no matter which way the camera
 * happens to be pointing. This is the standard HD-2D treatment.
 */
export function facingFor(dx: number, dz: number, cameraYaw: number): Facing {
  const relative = normalizeAngle(Math.atan2(dx, dz) - cameraYaw);
  const quarter = Math.PI / 4;

  if (Math.abs(relative) < quarter) return 'south'; // heading toward the camera
  if (Math.abs(relative) > 3 * quarter) return 'north'; // heading away
  return relative > 0 ? 'east' : 'west';
}

/** Wrap into [-PI, PI). */
function normalizeAngle(radians: number): number {
  return Math.atan2(Math.sin(radians), Math.cos(radians));
}

/* ------------------------------------------------------------------ */
/* Pokemon walkers                                                     */
/* ------------------------------------------------------------------ */

/**
 * The HGSS follower sheets are composed by `scripts/fetch-sprites.mjs` as
 * [down x4][up x4][left x4][right x4]. Unlike the GBA character sheets these
 * have real art for every direction, so nothing is mirrored.
 */
export const WALKER_FRAME_COUNT = 16;

const WALKER_BLOCK: Record<Facing, number> = {
  south: 0, // down
  north: 1, // up
  west: 2,
  east: 3,
};

export function walkerFrameFor(facing: Facing, walkPhase: number | null): SheetFrame {
  const block = WALKER_BLOCK[facing] * 4;
  if (walkPhase === null) return { frame: block, flip: false };

  const step = Math.floor(walkPhase) % 4;
  return { frame: block + ((step + 4) % 4), flip: false };
}

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

export interface Sheet {
  texture: THREE.Texture;
  /** Frames across the strip. Read from the image once it has loaded. */
  frameCount: number;
}

const loader = new THREE.TextureLoader();
const cache = new Map<string, Sheet>();

export function getSheet(name: string): Sheet {
  const hit = cache.get(name);
  if (hit) return hit;

  // Frame count is unknown until the image arrives; nine is the standard and
  // is corrected in place on load, which is why Sheet is a mutable object.
  const sheet: Sheet = { texture: loadSheetTexture(name, (count) => (sheet.frameCount = count)), frameCount: 9 };
  cache.set(name, sheet);
  return sheet;
}

function loadSheetTexture(name: string, onSize: (frameCount: number) => void): THREE.Texture {
  const texture = loader.load(`/assets/overworld/${name}.png`, (loaded) => {
    const image = loaded.image as { width?: number } | undefined;
    if (image?.width) onSize(Math.max(1, Math.round(image.width / FRAME_WIDTH)));
  });

  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

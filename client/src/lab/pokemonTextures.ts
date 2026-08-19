import * as THREE from 'three';

/**
 * Loads the FireRed/LeafGreen front sprites cached under
 * `client/public/assets/pokemon/` by `scripts/fetch-sprites.mjs`.
 *
 * Front battle sprites are exactly right for a camera-facing billboard: they
 * already look at the viewer, so no per-direction sheet is needed.
 */

const loader = new THREE.TextureLoader();
const cache = new Map<number, THREE.Texture>();
const walkerCache = new Map<number, THREE.Texture>();

/** The FRLG front battle sprite. Used by the UI panels, not the 3D lab. */
export function pokemonTexture(dex: number): THREE.Texture {
  const hit = cache.get(dex);
  if (hit) return hit;

  const tex = pixelTexture(`/assets/pokemon/${dex}.png`);
  cache.set(dex, tex);
  return tex;
}

/**
 * The HeartGold/SoulSilver follower sprite, as a 16-frame walking sheet built
 * by `scripts/fetch-sprites.mjs`: four directions of four frames each, laid out
 * [down][up][left][right].
 *
 * FRLG has no walking Pokemon of its own, so these come from the one game that
 * does - the generation where your Pokemon follows you around.
 */
export function pokemonWalkerTexture(dex: number): THREE.Texture {
  const hit = walkerCache.get(dex);
  if (hit) return hit;

  const tex = pixelTexture(`/assets/walkers/${dex}.png`);
  walkerCache.set(dex, tex);
  return tex;
}

function pixelTexture(url: string): THREE.Texture {
  const tex = loader.load(url);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

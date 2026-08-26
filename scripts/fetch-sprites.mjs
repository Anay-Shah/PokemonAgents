/**
 * Downloads the sprites PokeLab displays, in two passes.
 *
 * 1. Pokemon battle sprites, from PokeAPI/sprites (generation-iii FireRed and
 *    LeafGreen front sprites - exactly what a camera-facing billboard wants).
 * 2. Character overworld sheets, from pret/pokefirered - the FireRed
 *    decompilation, which ships the real game graphics as PNGs. These are
 *    horizontal 16x32 strips with the standard nine-frame walk convention.
 *
 * All of it is Nintendo / Game Freak / Creatures intellectual property. It is
 * fetched to gitignored directories for local personal use, and is never
 * committed or redistributed by this repo.
 *
 *   node scripts/fetch-sprites.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import UPNG from 'upng-js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POKEMON_DIR = path.join(ROOT, 'client', 'public', 'assets', 'pokemon');
const OVERWORLD_DIR = path.join(ROOT, 'client', 'public', 'assets', 'overworld');
const WALKER_DIR = path.join(ROOT, 'client', 'public', 'assets', 'walkers');

const BASE =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-iii/firered-leafgreen/';
/** Later generations are the fallback for anything FRLG never drew. */
const FALLBACK = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
const OVERWORLD_BASE =
  'https://raw.githubusercontent.com/pret/pokefirered/master/graphics/object_events/pics/people/';
/** HeartGold/SoulSilver follower sprites: four directions, four frames each. */
const WALKER_BASE =
  'https://raw.githubusercontent.com/teobz/pkmn-hgss-animated-overworld-sprites/main/APNG/by-pokemon/';
const WALKER_INDEX =
  'https://api.github.com/repos/teobz/pkmn-hgss-animated-overworld-sprites/contents/APNG/by-pokemon';

/** Order the composed sheet is laid out in; the client relies on this. */
const WALKER_DIRECTIONS = ['down', 'up', 'left', 'right'];

// Kept in sync with ALL_DEX_NUMBERS in shared/src/species.ts: Ash's team plus
// every themed activity pool.
const DEX = [
  3, 6, 7, 9, 16, 25, 26, 59, 62, 64, 65, 71, 78, 92, 93, 94, 97, 103,
  114, 122, 125, 126, 130, 133, 134, 135, 200,
];

// Kept in sync with SHEET_FOR_CLASS and CAST_SHEETS in client/src/lab/people.ts.
const OVERWORLD = [
  'red_normal', // the player - Ash
  'blue', // the CHAMPION - Gary
  'prof_oak',
  'daisy',
  'scientist',
  'youngster',
  'lass',
  'bug_catcher',
  'cooltrainer_m',
  'hiker',
  'beauty',
  'poke_maniac',
  'picnicker',
  'camper',
  // Ecruteak's residents.
  'agatha',
  'mr_fuji',
  'channeler',
  'clerk',
  'nurse',
];

async function downloadTo(dir, name, bases) {
  const dest = path.join(dir, `${name}.png`);
  try {
    await fs.access(dest);
    return 'cached';
  } catch {
    /* not downloaded yet */
  }

  for (const base of bases) {
    const res = await fetch(base + name + '.png');
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) continue;
    await fs.writeFile(dest, buf);
    return base === bases[0] ? 'ok' : 'fallback';
  }
  return 'missing';
}

/** Small concurrency so we stay polite to raw.githubusercontent.com. */
async function runPass(label, dir, names, bases) {
  await fs.mkdir(dir, { recursive: true });
  console.log(`${label}: ${names.length} into ${path.relative(ROOT, dir)}`);

  const tally = { ok: 0, fallback: 0, cached: 0, missing: 0 };
  const missing = [];
  const queue = [...names];

  const workers = Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const name = queue.shift();
      try {
        const result = await downloadTo(dir, name, bases);
        tally[result]++;
        if (result === 'missing') missing.push(name);
      } catch (err) {
        tally.missing++;
        missing.push(name);
        console.error(`  ${name} failed: ${err.message}`);
      }
    }
  });
  await Promise.all(workers);

  console.log(
    `  ${tally.ok} downloaded, ${tally.fallback} fallback, ${tally.cached} cached, ${tally.missing} missing`,
  );
  if (missing.length) console.log(`  missing: ${missing.join(', ')}`);
  return missing.length;
}

/* ------------------------------------------------------------------ */
/* HGSS walkers                                                        */
/* ------------------------------------------------------------------ */

/**
 * The upstream folders are named `025_pikachu`, so we need the slug as well as
 * the number. One listing call gets us the whole mapping.
 */
async function walkerFolders() {
  const res = await fetch(WALKER_INDEX, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`walker index: HTTP ${res.status}`);

  const byDex = new Map();
  for (const entry of await res.json()) {
    const dex = Number(entry.name.slice(0, entry.name.indexOf('_')));
    if (Number.isFinite(dex)) byDex.set(dex, entry.name);
  }
  return byDex;
}

/**
 * Composes the four directional APNGs into one horizontal spritesheet.
 *
 * Each source is a 32x32 animation of four frames. Decoding them here rather
 * than at runtime means the client only ever deals with a plain static sheet,
 * using exactly the same frame-selection path as the character sprites.
 *
 * Layout: [down x4][up x4][left x4][right x4] = 16 frames.
 */
async function buildWalker(dex, folder) {
  const dest = path.join(WALKER_DIR, `${dex}.png`);
  try {
    await fs.access(dest);
    return 'cached';
  } catch {
    /* not built yet */
  }

  const frames = [];
  let size = 0;

  for (const direction of WALKER_DIRECTIONS) {
    const res = await fetch(`${WALKER_BASE}${folder}/regular/${direction}.png`);
    if (!res.ok) return 'missing';

    const decoded = UPNG.decode(await res.arrayBuffer());
    // toRGBA8 composites each APNG frame against the ones before it, which is
    // what we want - frames are stored as deltas.
    const rgba = UPNG.toRGBA8(decoded);
    if (rgba.length === 0) return 'missing';

    size = decoded.width;
    for (let i = 0; i < 4; i++) {
      // Some entries animate on fewer frames; repeat the last to keep the
      // sheet a predictable 16 frames wide.
      frames.push(new Uint8Array(rgba[Math.min(i, rgba.length - 1)]));
    }
  }

  const sheetWidth = size * frames.length;
  const sheet = new Uint8Array(sheetWidth * size * 4);

  frames.forEach((frame, index) => {
    const originX = index * size;
    for (let y = 0; y < size; y++) {
      const from = y * size * 4;
      const to = (y * sheetWidth + originX) * 4;
      sheet.set(frame.subarray(from, from + size * 4), to);
    }
  });

  const png = UPNG.encode([sheet.buffer], sheetWidth, size, 0);
  await fs.writeFile(dest, Buffer.from(png));
  return 'ok';
}

async function runWalkerPass() {
  await fs.mkdir(WALKER_DIR, { recursive: true });
  console.log(`HGSS walkers: ${DEX.length} into ${path.relative(ROOT, WALKER_DIR)}`);

  let folders;
  try {
    folders = await walkerFolders();
  } catch (err) {
    console.error(`  index failed: ${err.message}`);
    return DEX.length;
  }

  const tally = { ok: 0, cached: 0, missing: 0 };
  const missing = [];
  const queue = [...DEX];

  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const dex = queue.shift();
      const folder = folders.get(dex);
      if (!folder) {
        tally.missing++;
        missing.push(dex);
        continue;
      }
      try {
        const result = await buildWalker(dex, folder);
        tally[result]++;
        if (result === 'missing') missing.push(dex);
      } catch (err) {
        tally.missing++;
        missing.push(dex);
        console.error(`  #${dex} failed: ${err.message}`);
      }
    }
  });
  await Promise.all(workers);

  console.log(`  ${tally.ok} built, ${tally.cached} cached, ${tally.missing} missing`);
  if (missing.length) console.log(`  missing: ${missing.join(', ')}`);
  return missing.length;
}

async function main() {
  const a = await runPass('Pokemon sprites', POKEMON_DIR, DEX, [BASE, FALLBACK]);
  const b = await runPass('Overworld characters', OVERWORLD_DIR, OVERWORLD, [
    OVERWORLD_BASE,
  ]);
  const c = await runWalkerPass();

  console.log(a + b + c === 0 ? '\nDone.' : '\nDone, with missing assets above.');
}

await main();

import * as THREE from 'three';
import {
  EMISSIVE_TILES,
  MAP,
  MAP_HEIGHT,
  MAP_WIDTH,
  SIDE_REPEAT,
  TILES,
  TILE_HEIGHT,
  activeMap,
  isWalkable,
  tileToWorld,
  type TileKind,
} from './labMap.js';

/**
 * Builds whichever map is active: a ground plane, flat overlay tiles for mats
 * and paths, one instanced box mesh per solid tile kind, a point light per
 * glowing fixture, and the three starter Poke Balls when there is a ball table
 * to stand them on.
 *
 * Everything sits on the integer grid so the low-resolution render pass lands
 * cleanly on pixel boundaries.
 */

/**
 * How far a solid tile's *exposed* faces are pulled in, in tiles.
 *
 * Only faces that meet open floor are inset. A face that meets another solid
 * tile stays flush, so a bookshelf bank or a row of house walls is still one
 * unbroken block rather than a run of separated cubes. The result is a small
 * margin around every obstacle, which - with the standing clearance in
 * `labMap.clearanceOffset` - is what stops sprites reading as though they were
 * inside the furniture.
 */
const FURNITURE_INSET = 0.07;

/**
 * Everything in the built map that moves.
 *
 * There is deliberately no per-tile animation system: this is a list of
 * closures the renderer calls once a frame with the elapsed time, and today the
 * only things on it are the drifting water and the fountain. `elapsed` rather
 * than a delta so each animator is a pure function of the clock, and pausing
 * (a backgrounded tab) can never leave one mid-cycle.
 */
type Animator = (elapsed: number) => void;

export interface BuiltRoom {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function buildRoom(): BuiltRoom {
  const group = new THREE.Group();
  const map = activeMap();
  const textures = map.textures();
  const disposables: Array<{ dispose: () => void }> = [];
  const animators: Animator[] = [];

  /** Falls back to the ground art rather than throwing on an undrawn kind. */
  const artFor = (kind: TileKind) => textures[kind] ?? textures[map.ground]!;

  /* ---- ground ---- */

  const groundTex = artFor(map.ground).top.clone();
  groundTex.needsUpdate = true;
  groundTex.repeat.set(MAP_WIDTH, MAP_HEIGHT);

  const groundGeom = new THREE.PlaneGeometry(MAP_WIDTH, MAP_HEIGHT);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 1,
    metalness: 0,
  });
  const ground = new THREE.Mesh(groundGeom, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  disposables.push(groundGeom, groundMat, groundTex);

  /* ---- flat overlays: the lab's mat, Ecruteak's paths and flower beds ---- */

  for (const kind of MAP.flats) {
    const tiles: Array<[number, number]> = [];
    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (TILES[y][x] === kind) tiles.push(tileToWorld(x, y));
      }
    }
    if (tiles.length === 0) continue;

    // Water drifts. Its texture is cloned first: the offset is a property of
    // the texture, not the material, so scrolling the shared one would drag the
    // ground and the minimap art along with it.
    const flowing = kind === 'water';
    const art = flowing ? artFor(kind).top.clone() : artFor(kind).top;
    if (flowing) {
      art.needsUpdate = true;
      animators.push((t) => art.offset.set(Math.sin(t * 0.31) * 0.05, -t * 0.09));
      disposables.push(art);
    }

    const geom = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({
      map: art,
      roughness: 1,
      metalness: 0,
    });
    const mesh = new THREE.InstancedMesh(geom, mat, tiles.length);
    const dummy = new THREE.Object3D();
    tiles.forEach(([x, z], i) => {
      dummy.position.set(x, 0.015, z);
      dummy.rotation.x = -Math.PI / 2;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geom, mat);
  }

  /* ---- solid tiles ---- */

  // A kind is solid if the map gives it a height. Nothing is hard-coded here,
  // so a new map's furniture needs no changes to this file.
  const byKind = new Map<TileKind, Array<[number, number]>>();
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const kind = TILES[y][x];
      if (kind === 'void' || TILE_HEIGHT[kind] <= 0) continue;
      const list = byKind.get(kind) ?? [];
      list.push([x, y]);
      byKind.set(kind, list);
    }
  }

  for (const [kind, tiles] of byKind) {
    const height = TILE_HEIGHT[kind];
    const set = artFor(kind);
    const emissive = EMISSIVE_TILES.has(kind);

    const side = set.side.clone();
    side.needsUpdate = true;
    side.repeat.set(1, SIDE_REPEAT[kind] ?? 1);

    const sideMat = new THREE.MeshStandardMaterial({
      map: side,
      roughness: 1,
      metalness: 0,
      ...(emissive
        ? {
            emissive: new THREE.Color(0xffffff),
            emissiveMap: side,
            emissiveIntensity: 0.55,
          }
        : {}),
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: set.top,
      roughness: 1,
      metalness: 0,
    });

    // BoxGeometry group order: +x, -x, +y, -y, +z, -z
    const materials = [sideMat, sideMat, topMat, topMat, sideMat, sideMat];
    const geometry = new THREE.BoxGeometry(1, height, 1);
    const mesh = new THREE.InstancedMesh(geometry, materials, tiles.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const worldPositions: Array<[number, number]> = [];

    tiles.forEach(([tx, ty], i) => {
      // Inset only the faces that meet open floor, so runs of the same
      // furniture stay flush with each other.
      const west = isWalkable(tx - 1, ty) ? FURNITURE_INSET : 0;
      const east = isWalkable(tx + 1, ty) ? FURNITURE_INSET : 0;
      const north = isWalkable(tx, ty - 1) ? FURNITURE_INSET : 0;
      const south = isWalkable(tx, ty + 1) ? FURNITURE_INSET : 0;

      const [wx, wz] = tileToWorld(tx, ty);
      worldPositions.push([wx, wz]);

      dummy.position.set(wx + (west - east) / 2, height / 2, wz + (north - south) / 2);
      dummy.scale.set(1 - west - east, 1, 1 - north - south);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();

    group.add(mesh);
    disposables.push(geometry, sideMat, topMat, side);

    /* ---- glow from screens, machines and lanterns ---- */

    if (emissive) {
      const color = map.glowColor[kind] ?? 0xffffff;
      for (const [x, z] of worldPositions) {
        const light = new THREE.PointLight(color, 3.2, 5, 2);
        light.position.set(x, height + 0.3, z);
        group.add(light);
      }
    }

    /* ---- the fountain's jet, spray and ripples ---- */

    if (kind === 'fountain') {
      const centre = worldPositions.reduce(
        (acc, [x, z]) => [acc[0] + x / worldPositions.length, acc[1] + z / worldPositions.length],
        [0, 0],
      );
      buildFountain(group, disposables, animators, centre[0], centre[1], height);
    }

    /* ---- the three starter Poke Balls ---- */

    if (kind === 'balltable') {
      const ballGeom = new THREE.SphereGeometry(0.16, 8, 6);
      const topHalf = new THREE.MeshStandardMaterial({ color: '#e2584a', roughness: 0.9 });
      const bottomGeom = new THREE.SphereGeometry(
        0.161,
        8,
        6,
        0,
        Math.PI * 2,
        Math.PI * 0.55,
        Math.PI,
      );
      const bottomHalf = new THREE.MeshStandardMaterial({
        color: '#f2f4f5',
        roughness: 0.9,
      });
      for (const [x, z] of worldPositions) {
        const ball = new THREE.Mesh(ballGeom, topHalf);
        ball.position.set(x, height + 0.16, z);
        ball.castShadow = true;
        const base = new THREE.Mesh(bottomGeom, bottomHalf);
        base.position.set(x, height + 0.1, z);
        group.add(ball, base);
      }
      disposables.push(ballGeom, topHalf, bottomGeom, bottomHalf);
    }
  }

  return {
    group,
    update: (elapsed: number) => {
      for (const animate of animators) animate(elapsed);
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/* ------------------------------------------------------------------ */
/* The fountain                                                        */
/* ------------------------------------------------------------------ */

/** How high the jet throws water above the rim of the basin, in world units. */
const JET_HEIGHT = 1.5;
/** Drops per jet, and how long one of them is in the air. */
const SPRAY_COUNT = 10;
const SPRAY_LIFE = 0.9;
/**
 * The arc, as a plain parabola: rise, then gravity. Tuned so a drop leaves the
 * top of the jet, peaks about a third of a tile higher, and lands back on the
 * water exactly as its life runs out - inside the rim, never on the paving.
 */
const SPRAY_RISE = 2.6;
const SPRAY_FALL = 4.74;

/**
 * The one thing on either map that moves of its own accord.
 *
 * Three parts, all cheap: a translucent column standing in the basin, a handful
 * of drops thrown up it and falling back on a parabola, and rings spreading
 * across the surface where they land. The basin tiles themselves are ordinary
 * furniture - this is only what sits on top of them.
 */
function buildFountain(
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  animators: Animator[],
  cx: number,
  cz: number,
  rimHeight: number,
): void {
  const surface = rimHeight + 0.05;

  const jetGeom = new THREE.CylinderGeometry(0.1, 0.28, JET_HEIGHT, 8, 1, true);
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#9fe0f5',
    emissive: new THREE.Color('#4f9fd0'),
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.55,
    roughness: 0.35,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const jet = new THREE.Mesh(jetGeom, waterMat);
  jet.position.set(cx, surface + JET_HEIGHT / 2, cz);
  group.add(jet);
  disposables.push(jetGeom, waterMat);

  const dropGeom = new THREE.SphereGeometry(0.075, 6, 5);
  const dropMat = new THREE.MeshStandardMaterial({
    color: '#bff0ff',
    emissive: new THREE.Color('#8fd4ee'),
    emissiveIntensity: 0.4,
    roughness: 0.3,
  });
  const drops: Array<{ mesh: THREE.Mesh; angle: number; phase: number }> = [];
  for (let i = 0; i < SPRAY_COUNT; i++) {
    const mesh = new THREE.Mesh(dropGeom, dropMat);
    group.add(mesh);
    drops.push({
      mesh,
      angle: (i / SPRAY_COUNT) * Math.PI * 2,
      // Offset in the cycle, so the drops leave the jet in a stream rather than
      // all at once. Irrational-ish step keeps them from re-synchronising.
      phase: (i * 0.61803) % 1,
    });
  }
  disposables.push(dropGeom, dropMat);

  const ringGeom = new THREE.RingGeometry(0.86, 1, 24);
  const rings = [0, 1, 2].map((i) => {
    const mat = new THREE.MeshBasicMaterial({
      color: '#dff4ff',
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeom, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(cx, surface + 0.02, cz);
    group.add(mesh);
    disposables.push(mat);
    return { mesh, mat, phase: i / 3 };
  });
  disposables.push(ringGeom);

  const light = new THREE.PointLight(0x9fe0f5, 1.4, 6, 2);
  light.position.set(cx, surface + JET_HEIGHT, cz);
  group.add(light);

  animators.push((t) => {
    // The column breathes rather than standing perfectly still.
    jet.scale.set(1, 1 + Math.sin(t * 3.1) * 0.06, 1);
    jet.rotation.y = t * 0.8;

    for (const drop of drops) {
      const age = (((t / SPRAY_LIFE + drop.phase) % 1) + 1) % 1;
      const life = age * SPRAY_LIFE;
      const radius = 0.16 + life * 0.85;
      drop.mesh.position.set(
        cx + Math.cos(drop.angle) * radius,
        surface + JET_HEIGHT + SPRAY_RISE * life - SPRAY_FALL * life * life,
        cz + Math.sin(drop.angle) * radius,
      );
    }

    for (const ring of rings) {
      const age = (((t * 0.6 + ring.phase) % 1) + 1) % 1;
      ring.mesh.scale.setScalar(0.25 + age * 0.7);
      ring.mat.opacity = 0.5 * (1 - age);
    }
  });
}

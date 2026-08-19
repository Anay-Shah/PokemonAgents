import * as THREE from 'three';
import {
  EMISSIVE_TILES,
  MAP_HEIGHT,
  MAP_WIDTH,
  SIDE_REPEAT,
  TILES,
  TILE_HEIGHT,
  tileToWorld,
  type TileKind,
} from './labMap.js';
import { getTileTextures } from './textures.js';

/**
 * Builds Oak's lab: one instanced box mesh per tile kind, a floor plane, the
 * entrance mat, a point light per glowing fixture, and the three starter Poke
 * Balls on the teal table.
 *
 * Everything sits on the integer grid so the low-resolution render pass lands
 * cleanly on pixel boundaries.
 */

/** Kinds drawn as boxes standing on the floor. */
const SOLID_KINDS: TileKind[] = [
  'wall',
  'partition',
  'bookshelf',
  'machine',
  'desk',
  'monitor',
  'balltable',
  'storage',
  'plant',
  'coil',
  'tank',
];

export function buildRoom(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const textures = getTileTextures();
  const disposables: Array<{ dispose: () => void }> = [];

  /* ---- floor ---- */

  const floorTex = textures.floor.top.clone();
  floorTex.needsUpdate = true;
  floorTex.repeat.set(MAP_WIDTH, MAP_HEIGHT);

  const floorGeom = new THREE.PlaneGeometry(MAP_WIDTH, MAP_HEIGHT);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 1,
    metalness: 0,
  });
  const floor = new THREE.Mesh(floorGeom, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  disposables.push(floorGeom, floorMat, floorTex);

  /* ---- entrance mat ---- */

  const matTiles: Array<[number, number]> = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      if (TILES[y][x] === 'mat' || TILES[y][x] === 'door') matTiles.push(tileToWorld(x, y));
    }
  }
  if (matTiles.length > 0) {
    const matGeom = new THREE.PlaneGeometry(1, 1);
    const matMat = new THREE.MeshStandardMaterial({
      map: textures.mat.top,
      roughness: 1,
      metalness: 0,
    });
    const mats = new THREE.InstancedMesh(matGeom, matMat, matTiles.length);
    const dummy = new THREE.Object3D();
    matTiles.forEach(([x, z], i) => {
      dummy.position.set(x, 0.015, z);
      dummy.rotation.x = -Math.PI / 2;
      dummy.updateMatrix();
      mats.setMatrixAt(i, dummy.matrix);
    });
    mats.instanceMatrix.needsUpdate = true;
    mats.receiveShadow = true;
    group.add(mats);
    disposables.push(matGeom, matMat);
  }

  /* ---- furniture and walls ---- */

  const byKind = new Map<TileKind, Array<[number, number]>>();
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const kind = TILES[y][x];
      if (!SOLID_KINDS.includes(kind)) continue;
      const list = byKind.get(kind) ?? [];
      list.push(tileToWorld(x, y));
      byKind.set(kind, list);
    }
  }

  for (const [kind, positions] of byKind) {
    const height = TILE_HEIGHT[kind];
    const set = textures[kind];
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
    const mesh = new THREE.InstancedMesh(geometry, materials, positions.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    positions.forEach(([x, z], i) => {
      dummy.position.set(x, height / 2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();

    group.add(mesh);
    disposables.push(geometry, sideMat, topMat, side);

    /* ---- glow from screens and machines ---- */

    if (emissive) {
      const color =
        kind === 'coil' ? 0x9fe8ff : kind === 'tank' ? 0x4ea8d8 : 0x6fd8ff;
      for (const [x, z] of positions) {
        const light = new THREE.PointLight(color, 3.2, 5, 2);
        light.position.set(x, height + 0.3, z);
        group.add(light);
      }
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
      for (const [x, z] of positions) {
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
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

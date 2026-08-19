import { MAP_HEIGHT, MAP_WIDTH, isWalkable } from './labMap.js';

export type Tile = [number, number];

/**
 * Four-directional A* over the lab's walkable tiles. Diagonals are deliberately
 * excluded so movement reads like grid-based GBA overworld walking.
 */
export function findPath(start: Tile, goal: Tile): Tile[] {
  const [sx, sy] = start;
  const [gx, gy] = goal;
  if (sx === gx && sy === gy) return [];
  if (!isWalkable(gx, gy)) return [];

  const key = (x: number, y: number) => y * MAP_WIDTH + x;
  const startKey = key(sx, sy);
  const goalKey = key(gx, gy);

  const cameFrom = new Map<number, number>();
  const gScore = new Map<number, number>([[startKey, 0]]);
  // Small map, so a sorted-insert frontier beats the complexity of a real heap.
  const open: Array<{ k: number; f: number }> = [
    { k: startKey, f: heuristic(sx, sy, gx, gy) },
  ];
  const closed = new Set<number>();

  while (open.length > 0) {
    const current = open.shift()!;
    if (current.k === goalKey) return reconstruct(cameFrom, goalKey);
    if (closed.has(current.k)) continue;
    closed.add(current.k);

    const cx = current.k % MAP_WIDTH;
    const cy = Math.floor(current.k / MAP_WIDTH);
    const base = gScore.get(current.k) ?? Infinity;

    for (const [dx, dy] of NEIGHBOURS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_WIDTH || ny >= MAP_HEIGHT) continue;
      if (!isWalkable(nx, ny)) continue;

      const nk = key(nx, ny);
      if (closed.has(nk)) continue;

      const tentative = base + 1;
      if (tentative >= (gScore.get(nk) ?? Infinity)) continue;

      cameFrom.set(nk, current.k);
      gScore.set(nk, tentative);
      insertSorted(open, { k: nk, f: tentative + heuristic(nx, ny, gx, gy) });
    }
  }

  return [];
}

const NEIGHBOURS: Array<[number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

function heuristic(x: number, y: number, gx: number, gy: number): number {
  return Math.abs(x - gx) + Math.abs(y - gy);
}

function insertSorted(list: Array<{ k: number; f: number }>, item: { k: number; f: number }): void {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].f < item.f) lo = mid + 1;
    else hi = mid;
  }
  list.splice(lo, 0, item);
}

function reconstruct(cameFrom: Map<number, number>, goalKey: number): Tile[] {
  const path: Tile[] = [];
  let k: number | undefined = goalKey;
  while (k !== undefined) {
    path.push([k % MAP_WIDTH, Math.floor(k / MAP_WIDTH)]);
    k = cameFrom.get(k);
  }
  path.reverse();
  path.shift(); // drop the tile the walker already occupies
  return path;
}

/** Nearest walkable tile to a target, for when a station slot is taken. */
export function nearestWalkable(x: number, y: number, maxRadius = 6): Tile {
  if (isWalkable(x, y)) return [x, y];
  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (isWalkable(nx, ny)) return [nx, ny];
      }
    }
  }
  return [x, y];
}

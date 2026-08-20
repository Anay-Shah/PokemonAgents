import { ECRUTEAK } from './ecruteak.js';
import { OAK_LAB } from './oakLab.js';
import type { WorldMap } from './types.js';

/**
 * Every place a session can be watched in.
 *
 * Adding one means adding a `WorldMap` here and nothing else: the renderer, the
 * stations, the collision and the minimap all read whichever map is active
 * through `labMap.ts`.
 */
export const MAPS: WorldMap[] = [OAK_LAB, ECRUTEAK];

export type MapId = 'oak-lab' | 'ecruteak';

export const DEFAULT_MAP_ID: MapId = 'oak-lab';

export function mapById(id: string): WorldMap {
  return MAPS.find((m) => m.id === id) ?? OAK_LAB;
}

export type { WorldMap } from './types.js';

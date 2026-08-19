import { useEffect, useRef } from 'react';
import { MAP_HEIGHT, MAP_WIDTH, TILES, worldToTile } from '../lab/labMap.js';
import { live } from '../state/gameStore.js';

/**
 * Top-down minimap of the lab with a dot per character. Drawn straight to a
 * canvas on an animation frame, reading `live` rather than the React store, so
 * it stays smooth while everything is moving.
 */

const SCALE = 5; // device pixels per tile

const TILE_COLOR: Record<string, string> = {
  wall: '#5b686c',
  partition: '#98a4aa',
  bookshelf: '#2f6bb0',
  machine: '#5aa0e0',
  desk: '#aab6ba',
  monitor: '#5fd8f8',
  balltable: '#4ec9a6',
  storage: '#5fd8f8',
  plant: '#4ea85a',
  coil: '#9fe8ff',
  tank: '#3f7fa8',
  mat: '#e2584a',
  door: '#e2584a',
  floor: '#e8eded',
};

export function Minimap(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    let frame = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const kind = TILES[y][x];
          const color = TILE_COLOR[kind];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
        }
      }

      for (const [id, pos] of live.positions) {
        const [tx, ty] = worldToTile(pos.x, pos.z);
        ctx.fillStyle = id.startsWith('npc:') ? '#f8d24a' : '#1d3550';
        ctx.fillRect(tx * SCALE - 1, ty * SCALE - 1, SCALE + 2, SCALE + 2);
      }

      const [px, py] = worldToTile(live.playerX, live.playerZ);
      ctx.fillStyle = '#e2584a';
      ctx.fillRect(px * SCALE - 2, py * SCALE - 2, SCALE + 4, SCALE + 4);

      frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="minimap frlg-box">
      <canvas ref={canvasRef} width={MAP_WIDTH * SCALE} height={MAP_HEIGHT * SCALE} />
    </div>
  );
}

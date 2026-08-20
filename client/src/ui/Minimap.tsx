import { useEffect, useRef } from 'react';
import { MAP_HEIGHT, MAP_WIDTH, TILES, activeMap, worldToTile } from '../lab/labMap.js';
import { live, useStore } from '../state/gameStore.js';

/**
 * Top-down minimap of the lab with a dot per character. Drawn straight to a
 * canvas on an animation frame, reading `live` rather than the React store, so
 * it stays smooth while everything is moving.
 */

/**
 * Device pixels per tile. Ecruteak is half again as wide as Oak's lab, so the
 * scale steps down for the larger maps rather than the panel growing to cover
 * the screen - and it steps by a whole pixel, because a fractional one would
 * put the tile grid off the pixel grid and undo the pixelated rendering.
 */
const scaleFor = (width: number): number => (width > 36 ? 4 : 5);

export function Minimap(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The palette and the canvas size both belong to whichever map is active, so
  // the whole draw loop is rebuilt when it changes.
  const { mapId } = useStore();
  const scale = scaleFor(MAP_WIDTH);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const tileColor = activeMap().minimapColors;

    let frame = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const kind = TILES[y][x];
          const color = tileColor[kind];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }

      for (const [id, pos] of live.positions) {
        const [tx, ty] = worldToTile(pos.x, pos.z);
        ctx.fillStyle = id.startsWith('npc:') ? '#f8d24a' : '#1d3550';
        ctx.fillRect(tx * scale - 1, ty * scale - 1, scale + 2, scale + 2);
      }

      const [px, py] = worldToTile(live.playerX, live.playerZ);
      ctx.fillStyle = '#e2584a';
      ctx.fillRect(px * scale - 2, py * scale - 2, scale + 4, scale + 4);

      frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [mapId, scale]);

  return (
    <div className="minimap frlg-box">
      <canvas ref={canvasRef} width={MAP_WIDTH * scale} height={MAP_HEIGHT * scale} />
    </div>
  );
}

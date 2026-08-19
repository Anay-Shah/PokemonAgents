import { useEffect, useRef } from 'react';
import { LabRenderer } from './LabRenderer.js';
import { useStore } from '../state/gameStore.js';

/**
 * The React side of the 3D view: mount a canvas, hand it to `LabRenderer`, and
 * push roster changes across. Everything else - geometry, characters, camera,
 * input, the render loop - lives in the renderer.
 */
export function LabScene(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<LabRenderer | null>(null);
  const { agents } = useStore();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new LabRenderer(canvas);
    rendererRef.current = renderer;
    renderer.start();

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__lab = renderer;
    }

    return () => {
      rendererRef.current = null;
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.setAgents(agents);
  }, [agents]);

  return <canvas ref={canvasRef} className="labscene" />;
}

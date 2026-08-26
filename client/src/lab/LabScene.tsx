import { useEffect, useRef } from 'react';
import { ROLE_ACTIVITY } from '@agentshell/shared';
import { LabRenderer } from './LabRenderer.js';
import { setActiveMap } from './labMap.js';
import { useStore } from '../state/gameStore.js';

/**
 * The React side of the 3D view: mount a canvas, hand it to `LabRenderer`, and
 * push roster changes across. Everything else - geometry, characters, camera,
 * input, the render loop - lives in the renderer.
 */
export function LabScene(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<LabRenderer | null>(null);
  const { agents, mapId, agentDialogues } = useStore();

  // Switching maps tears the scene down and builds the new one from scratch.
  // Everything the renderer holds - geometry, actors, station claims, lighting
  // - is map-specific, so rebuilding is both simpler and safer than migrating.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    setActiveMap(mapId);
    const renderer = new LabRenderer(canvas);
    rendererRef.current = renderer;
    renderer.start();

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__lab = renderer;
    }

    // The new scene starts empty; hand it the roster we already have.
    renderer.setAgents(agents);

    return () => {
      rendererRef.current = null;
      renderer.dispose();
    };
    // `agents` is deliberately not a dependency: it is pushed by the effect
    // below, and rebuilding the whole scene on every roster tick would reset
    // every walk in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapId]);

  useEffect(() => {
    rendererRef.current?.setAgents(agents);
  }, [agents]);

  // Show speech bubbles when new inter-agent dialogue arrives.
  const lastDialogueRef = useRef(0);
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || agentDialogues.length === 0) return;
    // Only process dialogues newer than what we last handled.
    for (const d of agentDialogues) {
      if (d.ts <= lastDialogueRef.current) break;
      const activity = ROLE_ACTIVITY[d.to];
      if (activity) renderer.showSpeechForRole(activity);
    }
    lastDialogueRef.current = agentDialogues[0].ts;
  }, [agentDialogues]);

  return <canvas ref={canvasRef} className="labscene" />;
}

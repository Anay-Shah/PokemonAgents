import { useEffect, useState } from 'react';
import { VIEW_LABEL, live } from '../state/gameStore.js';

/** How long the mode stays on screen after F5, in milliseconds. */
const FLASH_MS = 1600;

/**
 * "VIEW: FIRST PERSON" - shown for a moment after the camera changes
 * perspective, then gone.
 *
 * Polled from `live` on an interval rather than subscribed, for the same reason
 * `InteractPrompt` is: the camera is driven by the render loop, and pushing
 * every change through the store would re-render the whole overlay.
 */
export function ViewModeFlash(): React.JSX.Element | null {
  const [shown, setShown] = useState<{ at: number; label: string } | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      const at = live.viewModeChangedAt;
      setShown((current) => {
        if (at === 0 || performance.now() - at > FLASH_MS) return null;
        if (current?.at === at) return current;
        return { at, label: VIEW_LABEL[live.viewMode] };
      });
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  if (!shown) return null;

  return <div className="viewmode frlg-box">VIEW: {shown.label}</div>;
}

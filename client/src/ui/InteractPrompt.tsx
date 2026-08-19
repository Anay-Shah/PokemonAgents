import { useEffect, useState } from 'react';
import { live } from '../state/gameStore.js';

/**
 * "Press SPACE to talk to CHARMANDER" - reads the proximity result the player
 * controller writes every frame, polled rather than subscribed so walking
 * around never re-renders the overlay.
 */
export function InteractPrompt(): React.JSX.Element | null {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setLabel((current) => (current === live.nearbyLabel ? current : live.nearbyLabel));
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  if (!label) return null;

  return (
    <div className="prompt frlg-box">
      PRESS <b>SPACE</b> TO TALK TO {label}
    </div>
  );
}

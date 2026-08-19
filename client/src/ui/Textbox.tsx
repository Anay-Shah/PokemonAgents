import { useCallback, useEffect, useRef, useState } from 'react';
import { actions, useStore } from '../state/gameStore.js';

/**
 * The FireRed/LeafGreen dialogue box: white panel, blue double border,
 * typewriter text, blinking advance arrow.
 *
 * While it is open it owns the A button, so Space pages through lines instead
 * of re-triggering the interaction that opened it.
 */

/** Characters revealed per second. */
const TYPE_SPEED = 55;

export function Textbox(): React.JSX.Element | null {
  const { dialogue } = useStore();
  const [lineIndex, setLineIndex] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const raf = useRef<number>(0);

  const line = dialogue?.lines[lineIndex] ?? '';
  const complete = revealed >= line.length;

  useEffect(() => {
    setLineIndex(0);
    setRevealed(0);
  }, [dialogue]);

  // Typewriter.
  useEffect(() => {
    if (!dialogue || complete) return;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = (now - last) / 1000;
      last = now;
      setRevealed((r) => Math.min(line.length, r + delta * TYPE_SPEED));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [dialogue, line, complete]);

  const advance = useCallback(() => {
    if (!dialogue) return;
    if (!complete) {
      setRevealed(line.length);
      return;
    }
    if (lineIndex + 1 < dialogue.lines.length) {
      setLineIndex((i) => i + 1);
      setRevealed(0);
    } else {
      actions.closeDialogue();
    }
  }, [dialogue, complete, line.length, lineIndex]);

  useEffect(() => {
    if (!dialogue) return;
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'enter') {
        e.preventDefault();
        e.stopPropagation();
        advance();
      }
      if (key === 'escape' || key === 'backspace') actions.closeDialogue();
    };
    // Capture phase so this runs before the player's movement handler.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialogue, advance]);

  if (!dialogue) return null;

  return (
    <div className="textbox frlg-box" onClick={advance} role="presentation">
      <div className="textbox__speaker">{dialogue.speaker}</div>
      <p className="textbox__line">{line.slice(0, Math.floor(revealed))}</p>
      {complete && <span className="textbox__arrow">▼</span>}
    </div>
  );
}

import { LabScene } from './lab/LabScene.js';
import { Overlay } from './ui/Overlay.js';
import { useAgentSocket } from './net/useAgentSocket.js';

export function App(): React.JSX.Element {
  useAgentSocket();

  return (
    <div className="app">
      <LabScene />
      <Overlay />
    </div>
  );
}

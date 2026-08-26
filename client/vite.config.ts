import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const sharedSrc = fileURLToPath(new URL('../shared/src', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    // The shared workspace ships raw TypeScript, so point Vite at the source
    // rather than letting it treat the symlinked package as a prebuilt dep.
    alias: { '@agentshell/shared': sharedSrc },
  },
  server: {
    port: 4445,
    strictPort: true,
    open: true,
    fs: { allow: ['..'] },
  },
});

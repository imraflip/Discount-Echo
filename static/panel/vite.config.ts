import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  base: './',
  // Files in ../shared have no packages of their own, so they use this app's copies.
  resolve: { dedupe: ['react', 'react-dom', '@forge/bridge'] },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    rolldownOptions: {
      input: { entry: resolve(import.meta.dirname, 'discount-echo-panel.html') },
    },
  },
});

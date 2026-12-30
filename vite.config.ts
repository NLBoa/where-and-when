import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true, target: ['safari16', 'chrome110', 'firefox115'], assetsInlineLimit: 0 },
});

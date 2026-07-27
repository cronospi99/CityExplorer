import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build runs from GitHub Pages, a sub-folder or a LAN
  // server in a classroom without any extra configuration.
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
  server: {
    host: true,
    port: 5173,
  },
});

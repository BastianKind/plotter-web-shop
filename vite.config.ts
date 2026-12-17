import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    // GitHub Pages serves the site from /plotter-web-shop/; the dev server stays at the root.
    // The Docker image serves it from the root instead (BASE_PATH=/).
    base: command === 'build' ? (env.BASE_PATH || '/plotter-web-shop/') : '/',
    server: {
      port: 5173,
      // PLOTTER_API=http://localhost:8080 npm run dev sends orders to a running order server.
      proxy: env.PLOTTER_API ? { '/api': env.PLOTTER_API } : undefined,
    },
    // The Iconoir set is one lazily loaded ~1.1 MB chunk (≈140 KB gzipped); that's expected.
    build: { chunkSizeWarningLimit: 1200 },
  };
});

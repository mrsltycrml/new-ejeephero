import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function maplibreDevWorkerPlugin(): Plugin {
  const workerPath = path.resolve('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs');
  return {
    name: 'maplibre-dev-worker-raw',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '';
        const [pathname, query = ''] = rawUrl.split('?');
        if (
          pathname === '/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs' &&
          !query.split('&').some((part) => part === 'url' || part.startsWith('url='))
        ) {
          try {
            const body = fs.readFileSync(workerPath);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            res.end(body);
            return;
          } catch {
            // Fall through to Vite's default middleware if missing
          }
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [maplibreDevWorkerPlugin(), react(), tailwindcss()],
  envPrefix: ['VITE_', 'EXPO_PUBLIC_'],
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'maplibre',
              test: /node_modules[\\/]maplibre-gl/,
            },
            {
              name: 'supabase',
              test: /node_modules[\\/]@supabase/,
            },
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});

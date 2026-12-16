import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

import { handleApiRequest } from './server/api.js';

/**
 * Serves the JSON-file API (settings + custom playlists) from the Vite dev
 * server so `npm run dev` behaves like the production server.
 */
function apiPlugin(): Plugin {
  return {
    name: 'openspace-music-api',
    configureServer(server) {
      // Make non-VITE_ vars from .env (PASSWORD, ADMIN_PASSWORD, ...)
      // available to the API handler, like the production server does.
      const env = loadEnv('development', process.cwd(), '');
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }
      server.middlewares.use('/api', (req, res, next) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('error', next);
        req.on('end', () => {
          void (async () => {
            // Connect rewrites req.url to the path after the /api mount;
            // originalUrl keeps the full path the routes expect.
            const rawUrl = req.originalUrl ?? req.url ?? '/';
            const url = new URL(rawUrl, 'http://localhost');
            const raw = Buffer.concat(chunks).toString('utf8');
            let body: unknown = null;
            if (raw !== '') {
              try {
                body = JSON.parse(raw);
              } catch {
                body = null;
              }
            }
            const result = await handleApiRequest(
              req.method ?? 'GET',
              url.pathname,
              req.headers.authorization,
              body
            );
            res.statusCode = result.status;
            res.setHeader('content-type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(result.body));
          })().catch(next);
        });
      });
    }
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [apiPlugin(), react(), babel({ presets: [reactCompilerPreset()] })]
});

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { handleApiRequest } from './api.js';

/**
 * Production server: serves the built app (dist/) and the JSON-file API
 * (settings + custom playlists) on one port.
 *
 *   npm run build && npm start
 *
 * Environment: PORT (default 4173), PASSWORD, ADMIN_PASSWORD, DATA_DIR.
 * Missing values fall back to the project's .env file (real env vars win).
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(here, '..', 'dist');

// Minimal .env loader (KEY=VALUE lines); real environment variables win.
try {
  const raw = readFileSync(path.resolve(process.cwd(), '.env'), 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match !== null && match[1] !== undefined && process.env[match[1]] === undefined) {
      process.env[match[1]] = (match[2] ?? '').replace(/^["']|["']$/g, '');
    }
  }
} catch {
  // No .env file — rely on the real environment.
}

const PORT = Number(process.env['PORT'] ?? 4173);

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wav': 'audio/wav',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

/** Resolves a URL path inside `root`; null when it escapes the root. */
function safeJoin(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const resolved = path.resolve(root, `.${decoded}`);
  return resolved === root || resolved.startsWith(root + path.sep) ? resolved : null;
}

function serveFile(res: http.ServerResponse, filePath: string): void {
  const type =
    MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'content-type': type });
  createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (url.pathname.startsWith('/api/')) {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('error', () => {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
    });
    req.on('end', () => {
      void (async () => {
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
        res.writeHead(result.status, {
          'content-type': 'application/json; charset=utf-8'
        });
        res.end(JSON.stringify(result.body));
      })();
    });
    return;
  }

  let filePath = safeJoin(DIST_DIR, url.pathname);
  if (filePath !== null) {
    try {
      const stat = statSync(filePath);
      filePath = stat.isDirectory()
        ? path.join(filePath, 'index.html')
        : stat.isFile()
          ? filePath
          : null;
    } catch {
      filePath = null;
    }
  }
  if (filePath === null || !existsSync(filePath)) {
    filePath = path.join(DIST_DIR, 'index.html'); // SPA fallback
  }
  if (existsSync(filePath)) {
    serveFile(res, filePath);
  } else {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found — run "npm run build" first');
  }
});

server.listen(PORT, () => {
  console.log(`OpenSpace Music running at http://localhost:${PORT}`);
});

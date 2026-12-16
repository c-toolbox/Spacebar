import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * OpenSpace Music backend API.
 *
 * A small JSON-file-backed store for player settings and custom playlists.
 * The same handler runs as Vite dev-server middleware (see vite.config.ts)
 * and inside the production server (server/index.ts), so development and
 * production behave identically.
 *
 * Data lives in `data/` (git-ignored):
 *   data/settings.json   — player settings, shared by everyone on this server
 *   data/playlists.json  — custom playlists created in the UI
 *
 * Auth: mutating requests send the password as `Authorization: Bearer <pw>`.
 * The admin password unlocks playlist management (create/rename/delete);
 * the normal password unlocks saving settings and adding/removing tracks.
 * Read endpoints are open (they expose no secrets).
 */

export type Role = 'admin' | 'user';

export interface CustomTrack {
  kind: 'youtube' | 'audio-url';
  videoId?: string;
  url?: string;
  title: string;
  startSeconds?: number;
}

export interface CustomPlaylist {
  id: string;
  name: string;
  tracks: CustomTrack[];
}

export interface ApiResult {
  status: number;
  body: unknown;
}

const DATA_DIR = path.resolve(
  process.env['DATA_DIR'] ?? path.join(process.cwd(), 'data')
);
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const PLAYLISTS_FILE = path.join(DATA_DIR, 'playlists.json');

// Serialize writes so concurrent requests never interleave file writes.
let writeQueue: Promise<unknown> = Promise.resolve();
function enqueueWrite(task: () => Promise<void>): Promise<void> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(file, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await enqueueWrite(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  });
}

function passwordFromHeader(header: string | undefined): string | null {
  if (header === undefined) {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? null;
}

function roleFor(password: string | null): Role | null {
  if (password === null) {
    return null;
  }
  const admin = process.env['ADMIN_PASSWORD'];
  if (admin !== undefined && admin !== '' && password === admin) {
    return 'admin';
  }
  const normal = process.env['PASSWORD'];
  if (normal !== undefined && normal !== '' && password === normal) {
    return 'user';
  }
  return null;
}

function jsonError(status: number, message: string): ApiResult {
  return { status, body: { error: message } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asPlaylistArray(value: unknown): CustomPlaylist[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (p): p is CustomPlaylist =>
      isRecord(p) &&
      typeof p['id'] === 'string' &&
      typeof p['name'] === 'string' &&
      Array.isArray(p['tracks'])
  );
}

function trackIdOf(track: CustomTrack): string {
  return track.kind === 'youtube' ? `youtube:${track.videoId}` : `url:${track.url}`;
}

function sanitizeTrack(value: unknown): CustomTrack | null {
  if (
    !isRecord(value) ||
    typeof value['title'] !== 'string' ||
    value['title'].trim() === ''
  ) {
    return null;
  }
  if (
    value['kind'] === 'youtube' &&
    typeof value['videoId'] === 'string' &&
    value['videoId'] !== ''
  ) {
    const track: CustomTrack = {
      kind: 'youtube',
      videoId: value['videoId'],
      title: value['title'].trim()
    };
    if (
      typeof value['startSeconds'] === 'number' &&
      Number.isFinite(value['startSeconds'])
    ) {
      track.startSeconds = value['startSeconds'];
    }
    return track;
  }
  if (
    value['kind'] === 'audio-url' &&
    typeof value['url'] === 'string' &&
    value['url'] !== ''
  ) {
    return { kind: 'audio-url', url: value['url'], title: value['title'].trim() };
  }
  return null;
}

function sanitizeSettings(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) {
    return null;
  }
  const out: Record<string, unknown> = {};
  for (const key of ['crossfadeMs', 'fadeInMs', 'fadeOutMs'] as const) {
    const v = value[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[key] = Math.min(v, 60_000);
    }
  }
  for (const key of ['loop', 'normalize'] as const) {
    const v = value[key];
    if (typeof v === 'boolean') {
      out[key] = v;
    }
  }
  return out;
}

/**
 * Handles one API request. `authorization` is the raw request header value
 * (or undefined); `body` is the parsed JSON body (or null).
 */
export async function handleApiRequest(
  method: string,
  pathname: string,
  authorization: string | undefined,
  body: unknown
): Promise<ApiResult> {
  try {
    const role = roleFor(passwordFromHeader(authorization));

    if (method === 'GET' && pathname === '/api/settings') {
      const settings = await readJson<unknown>(SETTINGS_FILE, null);
      return { status: 200, body: isRecord(settings) ? settings : null };
    }

    if (method === 'PUT' && pathname === '/api/settings') {
      if (role === null) {
        return jsonError(401, 'A valid password is required');
      }
      const settings = sanitizeSettings(body);
      if (settings === null) {
        return jsonError(400, 'Invalid settings payload');
      }
      await writeJson(SETTINGS_FILE, settings);
      return { status: 200, body: settings };
    }

    if (method === 'GET' && pathname === '/api/playlists') {
      return {
        status: 200,
        body: asPlaylistArray(await readJson<unknown>(PLAYLISTS_FILE, []))
      };
    }

    if (method === 'POST' && pathname === '/api/playlists') {
      if (role !== 'admin') {
        return jsonError(403, 'The admin password is required for this');
      }
      const name =
        isRecord(body) && typeof body['name'] === 'string' ? body['name'].trim() : '';
      if (name === '') {
        return jsonError(400, 'Playlist name is required');
      }
      const playlists = asPlaylistArray(await readJson<unknown>(PLAYLISTS_FILE, []));
      if (playlists.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        return jsonError(409, 'A playlist with this name already exists');
      }
      const playlist: CustomPlaylist = {
        id: `custom:${Date.now().toString(36)}`,
        name,
        tracks: []
      };
      playlists.push(playlist);
      await writeJson(PLAYLISTS_FILE, playlists);
      return { status: 201, body: playlist };
    }

    const parts = pathname.split('/').filter(Boolean);
    const [, , playlistSegment] = parts;
    if (
      parts[1] === 'playlists' &&
      typeof playlistSegment === 'string' &&
      playlistSegment.startsWith('custom:')
    ) {
      const id = playlistSegment;
      const playlists = asPlaylistArray(await readJson<unknown>(PLAYLISTS_FILE, []));
      const playlist = playlists.find((p) => p.id === id);
      if (playlist === undefined) {
        return jsonError(404, 'Playlist not found');
      }

      if (method === 'PUT' && parts.length === 3) {
        if (role !== 'admin') {
          return jsonError(403, 'The admin password is required for this');
        }
        const name =
          isRecord(body) && typeof body['name'] === 'string' ? body['name'].trim() : '';
        if (name === '') {
          return jsonError(400, 'Playlist name is required');
        }
        if (
          playlists.some(
            (p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase()
          )
        ) {
          return jsonError(409, 'A playlist with this name already exists');
        }
        playlist.name = name;
        await writeJson(PLAYLISTS_FILE, playlists);
        return { status: 200, body: playlist };
      }

      if (method === 'DELETE' && parts.length === 3) {
        if (role !== 'admin') {
          return jsonError(403, 'The admin password is required for this');
        }
        playlists.splice(playlists.indexOf(playlist), 1);
        await writeJson(PLAYLISTS_FILE, playlists);
        return { status: 200, body: playlist };
      }

      if (parts[3] === 'tracks') {
        if (method === 'POST' && parts.length === 4) {
          if (role === null) {
            return jsonError(401, 'A valid password is required');
          }
          const track = sanitizeTrack(body);
          if (track === null) {
            return jsonError(400, 'Invalid track payload');
          }
          // Re-adding the same track updates it instead of duplicating.
          const existing = playlist.tracks.find((t) => trackIdOf(t) === trackIdOf(track));
          if (existing !== undefined) {
            existing.title = track.title;
            if (track.startSeconds !== undefined) {
              existing.startSeconds = track.startSeconds;
            }
          } else {
            playlist.tracks.push(track);
          }
          await writeJson(PLAYLISTS_FILE, playlists);
          return { status: 201, body: track };
        }

        if (method === 'DELETE' && parts.length === 5) {
          if (role === null) {
            return jsonError(401, 'A valid password is required');
          }
          const index = playlist.tracks.findIndex((t) => trackIdOf(t) === parts[4]);
          if (index === -1) {
            return jsonError(404, 'Track not found');
          }
          playlist.tracks.splice(index, 1);
          await writeJson(PLAYLISTS_FILE, playlists);
          return { status: 200, body: { ok: true } };
        }
      }
    }

    return jsonError(404, 'Not found');
  } catch (error) {
    console.error('[openspace-music] API error:', error);
    return jsonError(500, 'Internal server error');
  }
}

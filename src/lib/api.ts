import type { Settings } from './settings';

/**
 * Client for the OpenSpace Music backend API (settings + custom playlists).
 * The same-origin server is provided by the Vite dev server in development
 * and by `npm start` (dist-server) in production.
 *
 * The unlocked password is kept in sessionStorage and sent as a Bearer
 * token with mutating requests; the server validates it on every call.
 */

export type Role = 'admin' | 'user';

const AUTH_KEY = 'openspace-music-auth';
const CREDENTIAL_KEY = 'openspace-music-credential';

/** The role stored by the password gate (or null when locked out). */
export function storedRole(): Role | null {
  const role = sessionStorage.getItem(AUTH_KEY);
  return role === 'admin' || role === 'user' ? role : null;
}

/** Stores the unlocked role and the password used (for API requests). */
export function storeAuth(role: Role, password: string): void {
  try {
    sessionStorage.setItem(AUTH_KEY, role);
    sessionStorage.setItem(CREDENTIAL_KEY, password);
  } catch {
    // Storage unavailable — the session just won't persist.
  }
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const credential = sessionStorage.getItem(CREDENTIAL_KEY);
  const response = await fetch(path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(credential !== null ? { authorization: `Bearer ${credential}` } : {}),
      ...init?.headers
    }
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { error?: unknown };
      if (typeof data.error === 'string') {
        message = data.error;
      }
    } catch {
      // Non-JSON error body — keep the generic message.
    }
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as T;
}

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

export const api = {
  getSettings: (): Promise<Settings | null> => request<Settings | null>('/api/settings'),
  saveSettings: (settings: Settings): Promise<Settings> =>
    request<Settings>('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  getPlaylists: (): Promise<CustomPlaylist[]> =>
    request<CustomPlaylist[]>('/api/playlists'),
  createPlaylist: (name: string): Promise<CustomPlaylist> =>
    request<CustomPlaylist>('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name })
    }),
  renamePlaylist: (id: string, name: string): Promise<CustomPlaylist> =>
    request<CustomPlaylist>(`/api/playlists/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name })
    }),
  deletePlaylist: (id: string): Promise<CustomPlaylist> =>
    request<CustomPlaylist>(`/api/playlists/${id}`, { method: 'DELETE' }),
  addTrack: (playlistId: string, track: CustomTrack): Promise<CustomTrack> =>
    request<CustomTrack>(`/api/playlists/${playlistId}/tracks`, {
      method: 'POST',
      body: JSON.stringify(track)
    }),
  removeTrack: (playlistId: string, trackId: string): Promise<{ ok: boolean }> =>
    request<{ ok: boolean }>(
      `/api/playlists/${playlistId}/tracks/${encodeURIComponent(trackId)}`,
      {
        method: 'DELETE'
      }
    )
};

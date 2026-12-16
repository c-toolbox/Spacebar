import { api, type CustomTrack } from './api';
import { prettify } from './format';
import type {
  AudioUrlTrack,
  Chapter,
  LocalTrack,
  Playlist,
  Track,
  TrackGroup,
  YouTubeTrack
} from './types';
import {
  fetchYouTubeTitle,
  loadYouTubeTracks,
  YOUTUBE_PLAYLIST_NAME,
  youtubeThumbnailUrl
} from './youtube';

/**
 * Local music lives in `src/music/`. Each subfolder is one playlist; audio
 * files inside it are the tracks. An image with the same base name as an
 * audio file (e.g. `01.mp3` + `01.png`) is used as the track artwork.
 *
 * A playlist folder may contain a `.metafile` (JSON) that determines the
 * structure: display name, track groups, track order, per-track titles and
 * sub-chapters.
 *
 * Vite resolves the globs at build time, so adding a file to the folder is
 * all that is needed to add a track or a whole new playlist.
 *
 * On top of the built-in playlists (folders + `youtube.txt`) the user can
 * create custom playlists at runtime and add YouTube / direct-URL tracks to
 * any playlist. Custom playlists and their tracks are persisted on the
 * server (data/playlists.json); tracks added to built-in playlists live in
 * memory only — nothing is written to the music folder.
 */
const audioUrls = import.meta.glob('../music/**/*.{mp3,ogg,flac,wav,m4a,webm}', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>;

const artUrls = import.meta.glob('../music/**/*.{png,jpg,jpeg,webp,avif,gif}', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>;

const metaFiles = import.meta.glob('../music/**/.metafile', {
  eager: true,
  query: '?raw',
  import: 'default',
  // Dotfiles are skipped by default; `exhaustive` includes hidden files.
  exhaustive: true
}) as Record<string, string>;

const MUSIC_PREFIX = '../music/';
const YOUTUBE_PLAYLIST_ID = 'local:youtube';
const ART_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'] as const;

/** Structure of a playlist's `.metafile` (all fields optional). */
interface MetaFile {
  name?: unknown;
  groups?: unknown;
  order?: unknown;
  tracks?: unknown;
}

interface MetaTrackEntry {
  file?: unknown;
  title?: unknown;
  chapters?: unknown;
}

interface MetaGroupEntry {
  title?: unknown;
  tracks?: unknown;
}

function toPosix(path: string): string {
  return path.replace(/\\/g, '/');
}

function findArtUrl(basePath: string): string | undefined {
  for (const ext of ART_EXTENSIONS) {
    const url = artUrls[`${basePath}.${ext}`];
    if (url !== undefined) {
      return url;
    }
  }
  return undefined;
}

function parseMetaFile(raw: string | undefined): MetaFile | null {
  if (raw === undefined) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as MetaFile;
  } catch {
    return null;
  }
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
}

function asTrackEntries(value: unknown): MetaTrackEntry[] {
  return Array.isArray(value)
    ? value.filter(
        (v): v is MetaTrackEntry =>
          v !== null && typeof v === 'object' && !Array.isArray(v)
      )
    : [];
}

interface ParsedGroup {
  title?: string;
  files: string[];
}

/**
 * Parses the metafile `groups` field ("sub-playlists"): an array of
 * `{title?, tracks: [file, ...]}` sections. Entries without a usable track
 * list are skipped.
 */
function parseGroups(value: unknown): ParsedGroup[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const groups: ParsedGroup[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }
    const { title, tracks } = entry as MetaGroupEntry;
    const files = asStringArray(tracks);
    if (files.length === 0) {
      continue;
    }
    const group: ParsedGroup = { files };
    if (typeof title === 'string' && title !== '') {
      group.title = title;
    }
    groups.push(group);
  }
  return groups;
}

function parseChapters(value: unknown): Chapter[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const chapters = value
    .filter(
      (c): c is { time: number; title: string } =>
        c !== null &&
        typeof c === 'object' &&
        typeof (c as { time?: unknown }).time === 'number' &&
        typeof (c as { title?: unknown }).title === 'string'
    )
    .map((c) => ({ time: c.time, title: c.title }))
    .sort((a, b) => a.time - b.time);
  return chapters.length > 0 ? chapters : undefined;
}

interface DiscoveredTrack {
  track: LocalTrack;
  fileName: string;
}

/** Discovers all local playlists from the music folder. */
export function discoverLocalPlaylists(): Playlist[] {
  const byFolder = new Map<string, DiscoveredTrack[]>();

  for (const [path, url] of Object.entries(audioUrls)) {
    const relative = toPosix(path).slice(MUSIC_PREFIX.length);
    const segments = relative.split('/');
    const fileName = segments.at(-1) ?? '';
    const baseName = fileName.replace(/\.[^.]+$/, '');
    const folder = segments.length > 1 ? (segments[0] ?? 'Music') : 'Music';
    const basePath = toPosix(path).replace(/\.[^.]+$/, '');

    const track: LocalTrack = {
      id: `local:${relative}`,
      kind: 'local',
      title: prettify(baseName),
      playlist: prettify(folder),
      url
    };
    const artUrl = findArtUrl(basePath);
    if (artUrl !== undefined) {
      track.artUrl = artUrl;
    }

    const list = byFolder.get(folder);
    if (list === undefined) {
      byFolder.set(folder, [{ track, fileName }]);
    } else {
      list.push({ track, fileName });
    }
  }

  const playlists: Playlist[] = [];
  for (const [folder, discovered] of byFolder) {
    const meta = parseMetaFile(metaFiles[`../music/${folder}/.metafile`]);
    const name =
      typeof meta?.name === 'string' && meta.name !== '' ? meta.name : prettify(folder);

    // Track order: groups first (in the order listed in the metafile, tracks
    // in the order listed within each group), then the remaining tracks —
    // explicit `order` list first, then natural file name. A file listed in a
    // group is placed there regardless of `order`; a file listed in several
    // groups belongs to the first one.
    const byFile = new Map<string, DiscoveredTrack>();
    for (const item of discovered) {
      if (!byFile.has(item.fileName)) {
        byFile.set(item.fileName, item);
      }
    }
    const metaGroups = parseGroups(meta?.groups);
    const used = new Set<string>();
    const grouped = metaGroups.map((group) => {
      const items: DiscoveredTrack[] = [];
      for (const file of group.files) {
        if (used.has(file)) {
          continue;
        }
        const item = byFile.get(file);
        if (item === undefined) {
          continue;
        }
        used.add(file);
        items.push(item);
      }
      return items;
    });
    const orderIndex = new Map<string, number>();
    asStringArray(meta?.order).forEach((file, index) => {
      if (!orderIndex.has(file)) {
        orderIndex.set(file, index);
      }
    });
    const rest = discovered
      .filter((item) => !used.has(item.fileName))
      .sort((a, b) => {
        const ia = orderIndex.get(a.fileName) ?? Number.MAX_SAFE_INTEGER;
        const ib = orderIndex.get(b.fileName) ?? Number.MAX_SAFE_INTEGER;
        if (ia !== ib) {
          return ia - ib;
        }
        return a.fileName.localeCompare(b.fileName, undefined, { numeric: true });
      });
    const ordered = [...grouped.flat(), ...rest];

    // Per-track titles and sub-chapters from the metafile.
    const metaByFile = new Map<string, MetaTrackEntry>();
    for (const entry of asTrackEntries(meta?.tracks)) {
      if (typeof entry.file === 'string' && !metaByFile.has(entry.file)) {
        metaByFile.set(entry.file, entry);
      }
    }

    const tracks = ordered.map(({ track, fileName }) => {
      const next: LocalTrack = { ...track, playlist: name };
      const entry = metaByFile.get(fileName);
      if (entry !== undefined) {
        if (typeof entry.title === 'string' && entry.title !== '') {
          next.title = entry.title;
        }
        const chapters = parseChapters(entry.chapters);
        if (chapters !== undefined) {
          next.chapters = chapters;
        }
      }
      return next;
    });

    // Display structure for the groups (skips groups without any track).
    const groups: TrackGroup[] = grouped
      .map((items, index) => {
        const group: TrackGroup = { trackIds: items.map((item) => item.track.id) };
        const title = metaGroups[index]?.title;
        if (title !== undefined) {
          group.title = title;
        }
        return group;
      })
      .filter((group) => group.trackIds.length > 0);

    const playlist: Playlist = { id: `local:${folder}`, name, builtIn: true, tracks };
    if (groups.length > 0) {
      playlist.groups = groups;
    }
    playlists.push(playlist);
  }

  return playlists.sort((a, b) => a.name.localeCompare(b.name));
}

function buildYouTubePlaylist(): Playlist | null {
  const tracks = loadYouTubeTracks();
  if (tracks.length === 0) {
    return null;
  }
  return {
    id: YOUTUBE_PLAYLIST_ID,
    name: YOUTUBE_PLAYLIST_NAME,
    builtIn: true,
    tracks: tracks.map((track) => ({ ...track, playlist: YOUTUBE_PLAYLIST_NAME }))
  };
}

const youtubePlaylist = buildYouTubePlaylist();
let playlists: Playlist[] = [
  ...discoverLocalPlaylists(),
  ...(youtubePlaylist !== null ? [youtubePlaylist] : [])
].sort((a, b) => a.name.localeCompare(b.name));

let snapshot: Playlist[] = playlists;
let customLoaded = false;
const listeners = new Set<() => void>();

function refresh(): void {
  snapshot = playlists;
  for (const listener of listeners) {
    listener();
  }
}

/** Subscribe to playlist changes (pairs with `useSyncExternalStore`). */
export function subscribePlaylists(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Stable snapshot of all playlists; its identity changes on every mutation. */
export function getPlaylistsSnapshot(): Playlist[] {
  return snapshot;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message !== '') {
    return error.message;
  }
  return 'Could not reach the server';
}

/** Hydrates a server-stored track into a playable track. */
function hydrateTrack(track: CustomTrack, playlistName: string): Track {
  if (track.kind === 'youtube' && typeof track.videoId === 'string') {
    const youtubeTrack: YouTubeTrack = {
      id: `youtube:${track.videoId}`,
      kind: 'youtube',
      videoId: track.videoId,
      artUrl: youtubeThumbnailUrl(track.videoId),
      title: track.title,
      playlist: playlistName,
      chapters: []
    };
    if (typeof track.startSeconds === 'number') {
      youtubeTrack.startSeconds = track.startSeconds;
    }
    return youtubeTrack;
  }
  return {
    id: `url:${track.url}`,
    kind: 'audio-url',
    url: track.url ?? '',
    title: track.title,
    playlist: playlistName
  };
}

/**
 * Loads the custom playlists stored on the server (data/playlists.json).
 * Safe to call more than once (React StrictMode); the fetch happens once.
 */
export function loadCustomPlaylists(): Promise<void> {
  if (customLoaded) {
    return Promise.resolve();
  }
  customLoaded = true;
  return api
    .getPlaylists()
    .then((stored) => {
      const custom: Playlist[] = stored.map((p) => ({
        id: p.id,
        name: p.name,
        builtIn: false,
        tracks: p.tracks.map((t) => hydrateTrack(t, p.name))
      }));
      playlists = [...playlists, ...custom];
      refresh();
    })
    .catch((error: unknown) => {
      console.error('Could not load custom playlists:', error);
    });
}

/**
 * Creates a new playlist on the server (data/playlists.json). The name is
 * uniquified against the existing playlists ("New playlist 2", ...).
 */
export function createPlaylist(
  name = 'New playlist'
): Promise<Playlist | { error: string }> {
  const base = name.trim() === '' ? 'New playlist' : name.trim();
  let candidate = base;
  let index = 2;
  while (playlists.some((p) => p.name.toLowerCase() === candidate.toLowerCase())) {
    candidate = `${base} ${index}`;
    index += 1;
  }
  return api
    .createPlaylist(candidate)
    .then((created) => {
      const playlist: Playlist = {
        id: created.id,
        name: created.name,
        builtIn: false,
        tracks: created.tracks.map((t) => hydrateTrack(t, created.name))
      };
      playlists = [...playlists, playlist];
      refresh();
      return playlist;
    })
    .catch((error: unknown) => ({ error: errorMessage(error) }));
}

/** Renames a custom playlist on the server. */
export function renamePlaylist(id: string, name: string): Promise<{ error?: string }> {
  const playlist = playlists.find((p) => p.id === id);
  if (playlist === undefined || playlist.builtIn) {
    return Promise.resolve({ error: 'This playlist cannot be renamed' });
  }
  const trimmed = name.trim();
  if (trimmed === '') {
    return Promise.resolve({ error: 'Give the playlist a name first' });
  }
  if (
    playlists.some((p) => p.id !== id && p.name.toLowerCase() === trimmed.toLowerCase())
  ) {
    return Promise.resolve({ error: 'A playlist with this name already exists' });
  }
  return api
    .renamePlaylist(id, trimmed)
    .then((renamed) => {
      playlists = playlists.map((p) =>
        p.id === id
          ? {
              ...p,
              name: renamed.name,
              tracks: p.tracks.map((t) => ({ ...t, playlist: renamed.name }))
            }
          : p
      );
      refresh();
      return {};
    })
    .catch((error: unknown) => ({ error: errorMessage(error) }));
}

/** Deletes a custom playlist from the server. */
export function deletePlaylist(id: string): Promise<{ error?: string }> {
  const playlist = playlists.find((p) => p.id === id);
  if (playlist === undefined || playlist.builtIn) {
    return Promise.resolve({ error: 'This playlist cannot be deleted' });
  }
  return api
    .deletePlaylist(id)
    .then(() => {
      playlists = playlists.filter((p) => p.id !== id);
      refresh();
      return {};
    })
    .catch((error: unknown) => ({ error: errorMessage(error) }));
}

/**
 * Adds a YouTube video to a playlist. Returns the new track, or an error
 * when the video is already part of that playlist.
 */
export function addYouTubeTrack(
  playlistId: string,
  videoId: string,
  title: string,
  startSeconds?: number
): Track | { error: string } {
  const playlist = playlists.find((p) => p.id === playlistId);
  if (playlist === undefined) {
    return { error: 'Unknown playlist' };
  }
  const id = `youtube:${videoId}`;
  if (playlist.tracks.some((track) => track.id === id)) {
    return { error: 'That video is already in this playlist' };
  }
  const track: YouTubeTrack = {
    id,
    kind: 'youtube',
    videoId,
    artUrl: youtubeThumbnailUrl(videoId),
    startSeconds,
    title,
    playlist: playlist.name,
    chapters: []
  };
  playlists = playlists.map((p) =>
    p.id === playlistId ? { ...p, tracks: [...p.tracks, track] } : p
  );
  refresh();
  if (!playlist.builtIn) {
    const stored: CustomTrack = { kind: 'youtube', videoId, title: track.title };
    if (startSeconds !== undefined) {
      stored.startSeconds = startSeconds;
    }
    void api.addTrack(playlist.id, stored).catch((error: unknown) => {
      console.error('Could not save the track to the server:', error);
    });
  }
  return track;
}

/**
 * Adds a direct audio URL to a playlist. Returns the new track, or an error
 * when the URL is already part of that playlist.
 */
export function addAudioTrack(
  playlistId: string,
  url: string,
  title: string
): Track | { error: string } {
  const playlist = playlists.find((p) => p.id === playlistId);
  if (playlist === undefined) {
    return { error: 'Unknown playlist' };
  }
  const id = `url:${url}`;
  if (playlist.tracks.some((track) => track.id === id)) {
    return { error: 'That URL is already in this playlist' };
  }
  const track: AudioUrlTrack = {
    id,
    kind: 'audio-url',
    url,
    title,
    playlist: playlist.name
  };
  playlists = playlists.map((p) =>
    p.id === playlistId ? { ...p, tracks: [...p.tracks, track] } : p
  );
  refresh();
  if (!playlist.builtIn) {
    void api
      .addTrack(playlist.id, { kind: 'audio-url', url, title: track.title })
      .catch((error: unknown) => {
        console.error('Could not save the track to the server:', error);
      });
  }
  return track;
}

/**
 * Resolves the real titles of the YouTube playlist (called once at startup).
 * Titles fall back to `YouTube <id>` when offline.
 */
export function resolveYouTubeTitles(): void {
  const playlist = playlists.find((p) => p.id === YOUTUBE_PLAYLIST_ID);
  if (playlist === undefined) {
    return;
  }
  void Promise.all(
    playlist.tracks.map(async (track) => {
      if (track.kind !== 'youtube') {
        return track;
      }
      return { ...track, title: await fetchYouTubeTitle(track.videoId) };
    })
  ).then((tracks) => {
    playlists = playlists.map((p) =>
      p.id === YOUTUBE_PLAYLIST_ID ? { ...p, tracks } : p
    );
    refresh();
  });
}

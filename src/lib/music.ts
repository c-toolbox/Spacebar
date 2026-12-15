import { prettify } from './format'
import type {
  AudioUrlTrack,
  Chapter,
  LocalTrack,
  Playlist,
  Track,
  YouTubeTrack
} from './types'
import {
  fetchYouTubeTitle,
  loadYouTubeTracks,
  YOUTUBE_PLAYLIST_NAME,
  youtubeThumbnailUrl
} from './youtube'

/**
 * Local music lives in `src/music/`. Each subfolder is one playlist; audio
 * files inside it are the tracks. An image with the same base name as an
 * audio file (e.g. `01.mp3` + `01.png`) is used as the track artwork.
 *
 * A playlist folder may contain a `.metafile` (JSON) that determines the
 * structure: display name, track order, per-track titles and sub-chapters.
 *
 * Vite resolves the globs at build time, so adding a file to the folder is
 * all that is needed to add a track or a whole new playlist.
 *
 * On top of the built-in playlists (folders + `youtube.txt`) the user can
 * create temporary playlists at runtime and add YouTube / direct-URL tracks
 * to any playlist. Runtime changes live in memory only — nothing is written
 * to the music folder.
 */
const audioUrls = import.meta.glob('../music/**/*.{mp3,ogg,flac,wav,m4a,webm}', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

const artUrls = import.meta.glob('../music/**/*.{png,jpg,jpeg,webp,avif,gif}', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

const metaFiles = import.meta.glob('../music/**/.metafile', {
  eager: true,
  query: '?raw',
  import: 'default',
  // Dotfiles are skipped by default; `exhaustive` includes hidden files.
  exhaustive: true
}) as Record<string, string>

const MUSIC_PREFIX = '../music/'
const YOUTUBE_PLAYLIST_ID = 'local:youtube'
const ART_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'] as const

/** Structure of a playlist's `.metafile` (all fields optional). */
interface MetaFile {
  name?: unknown
  order?: unknown
  tracks?: unknown
}

interface MetaTrackEntry {
  file?: unknown
  title?: unknown
  chapters?: unknown
}

function toPosix(path: string): string {
  return path.replace(/\\/g, '/')
}

function findArtUrl(basePath: string): string | undefined {
  for (const ext of ART_EXTENSIONS) {
    const url = artUrls[`${basePath}.${ext}`]
    if (url !== undefined) {
      return url
    }
  }
  return undefined
}

function parseMetaFile(raw: string | undefined): MetaFile | null {
  if (raw === undefined) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    return parsed as MetaFile
  } catch {
    return null
  }
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

function asTrackEntries(value: unknown): MetaTrackEntry[] {
  return Array.isArray(value)
    ? value.filter(
        (v): v is MetaTrackEntry => v !== null && typeof v === 'object' && !Array.isArray(v)
      )
    : []
}

function parseChapters(value: unknown): Chapter[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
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
    .sort((a, b) => a.time - b.time)
  return chapters.length > 0 ? chapters : undefined
}

interface DiscoveredTrack {
  track: LocalTrack
  fileName: string
}

/** Discovers all local playlists from the music folder. */
export function discoverLocalPlaylists(): Playlist[] {
  const byFolder = new Map<string, DiscoveredTrack[]>()

  for (const [path, url] of Object.entries(audioUrls)) {
    const relative = toPosix(path).slice(MUSIC_PREFIX.length)
    const segments = relative.split('/')
    const fileName = segments.at(-1) ?? ''
    const baseName = fileName.replace(/\.[^.]+$/, '')
    const folder = segments.length > 1 ? (segments[0] ?? 'Music') : 'Music'
    const basePath = toPosix(path).replace(/\.[^.]+$/, '')

    const track: LocalTrack = {
      id: `local:${relative}`,
      kind: 'local',
      title: prettify(baseName),
      playlist: prettify(folder),
      url
    }
    const artUrl = findArtUrl(basePath)
    if (artUrl !== undefined) {
      track.artUrl = artUrl
    }

    const list = byFolder.get(folder)
    if (list === undefined) {
      byFolder.set(folder, [{ track, fileName }])
    } else {
      list.push({ track, fileName })
    }
  }

  const playlists: Playlist[] = []
  for (const [folder, discovered] of byFolder) {
    const meta = parseMetaFile(metaFiles[`../music/${folder}/.metafile`])
    const name =
      typeof meta?.name === 'string' && meta.name !== '' ? meta.name : prettify(folder)

    // Track order: explicit `order` list first, then natural file name.
    const orderIndex = new Map<string, number>()
    asStringArray(meta?.order).forEach((file, index) => {
      if (!orderIndex.has(file)) {
        orderIndex.set(file, index)
      }
    })
    const ordered = [...discovered].sort((a, b) => {
      const ia = orderIndex.get(a.fileName) ?? Number.MAX_SAFE_INTEGER
      const ib = orderIndex.get(b.fileName) ?? Number.MAX_SAFE_INTEGER
      if (ia !== ib) {
        return ia - ib
      }
      return a.fileName.localeCompare(b.fileName, undefined, { numeric: true })
    })

    // Per-track titles and sub-chapters from the metafile.
    const metaByFile = new Map<string, MetaTrackEntry>()
    for (const entry of asTrackEntries(meta?.tracks)) {
      if (typeof entry.file === 'string' && !metaByFile.has(entry.file)) {
        metaByFile.set(entry.file, entry)
      }
    }

    const tracks = ordered.map(({ track, fileName }) => {
      const next: LocalTrack = { ...track, playlist: name }
      const entry = metaByFile.get(fileName)
      if (entry !== undefined) {
        if (typeof entry.title === 'string' && entry.title !== '') {
          next.title = entry.title
        }
        const chapters = parseChapters(entry.chapters)
        if (chapters !== undefined) {
          next.chapters = chapters
        }
      }
      return next
    })

    playlists.push({ id: `local:${folder}`, name, builtIn: true, tracks })
  }

  return playlists.sort((a, b) => a.name.localeCompare(b.name))
}

function buildYouTubePlaylist(): Playlist | null {
  const tracks = loadYouTubeTracks()
  if (tracks.length === 0) {
    return null
  }
  return {
    id: YOUTUBE_PLAYLIST_ID,
    name: YOUTUBE_PLAYLIST_NAME,
    builtIn: true,
    tracks: tracks.map((track) => ({ ...track, playlist: YOUTUBE_PLAYLIST_NAME }))
  }
}

const youtubePlaylist = buildYouTubePlaylist()
let playlists: Playlist[] = [
  ...discoverLocalPlaylists(),
  ...(youtubePlaylist !== null ? [youtubePlaylist] : [])
].sort((a, b) => a.name.localeCompare(b.name))

let snapshot: Playlist[] = playlists
let tempCounter = 0
const listeners = new Set<() => void>()

function refresh(): void {
  snapshot = playlists
  for (const listener of listeners) {
    listener()
  }
}

/** Subscribe to playlist changes (pairs with `useSyncExternalStore`). */
export function subscribePlaylists(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Stable snapshot of all playlists; its identity changes on every mutation. */
export function getPlaylistsSnapshot(): Playlist[] {
  return snapshot
}

/** Creates a new temporary (in-memory, unsaved) playlist. */
export function createPlaylist(name = 'New playlist'): Playlist {
  const playlist: Playlist = {
    id: `temp:${++tempCounter}`,
    name,
    builtIn: false,
    tracks: []
  }
  playlists = [...playlists, playlist]
  refresh()
  return playlist
}

/** Renames a playlist (usually a temporary one). */
export function renamePlaylist(id: string, name: string): void {
  const trimmed = name.trim()
  if (trimmed === '') {
    return
  }
  playlists = playlists.map((playlist) =>
    playlist.id === id ? { ...playlist, name: trimmed } : playlist
  )
  refresh()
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
  const playlist = playlists.find((p) => p.id === playlistId)
  if (playlist === undefined) {
    return { error: 'Unknown playlist' }
  }
  const id = `youtube:${videoId}`
  if (playlist.tracks.some((track) => track.id === id)) {
    return { error: 'That video is already in this playlist' }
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
  }
  playlists = playlists.map((p) =>
    p.id === playlistId ? { ...p, tracks: [...p.tracks, track] } : p
  )
  refresh()
  return track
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
  const playlist = playlists.find((p) => p.id === playlistId)
  if (playlist === undefined) {
    return { error: 'Unknown playlist' }
  }
  const id = `url:${url}`
  if (playlist.tracks.some((track) => track.id === id)) {
    return { error: 'That URL is already in this playlist' }
  }
  const track: AudioUrlTrack = {
    id,
    kind: 'audio-url',
    url,
    title,
    playlist: playlist.name
  }
  playlists = playlists.map((p) =>
    p.id === playlistId ? { ...p, tracks: [...p.tracks, track] } : p
  )
  refresh()
  return track
}

/**
 * Resolves the real titles of the YouTube playlist (called once at startup).
 * Titles fall back to `YouTube <id>` when offline.
 */
export function resolveYouTubeTitles(): void {
  const playlist = playlists.find((p) => p.id === YOUTUBE_PLAYLIST_ID)
  if (playlist === undefined) {
    return
  }
  void Promise.all(
    playlist.tracks.map(async (track) => {
      if (track.kind !== 'youtube') {
        return track
      }
      return { ...track, title: await fetchYouTubeTitle(track.videoId) }
    })
  ).then((tracks) => {
    playlists = playlists.map((p) => (p.id === YOUTUBE_PLAYLIST_ID ? { ...p, tracks } : p))
    refresh()
  })
}
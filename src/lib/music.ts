import type { LocalTrack, Playlist } from './types'

/**
 * Local music lives in `src/music/`. Each subfolder is one playlist; audio
 * files inside it are the tracks. An image with the same base name as an
 * audio file (e.g. `01.mp3` + `01.png`) is used as the track artwork.
 *
 * Vite resolves the globs at build time, so adding a file to the folder is
 * all that is needed to add a track or a whole new playlist.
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

const MUSIC_PREFIX = '../music/'
const ART_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'] as const

function toPosix(path: string): string {
  return path.replace(/\\/g, '/')
}

/** `my_cool_track` -> `My Cool Track`, `01` -> `Track 01`. */
function prettify(name: string): string {
  const spaced = name.replace(/[-_]+/g, ' ').trim()
  if (/^\d+$/.test(spaced)) {
    return `Track ${spaced}`
  }
  return spaced
    .split(' ')
    .filter(Boolean)
    .map((word) => (word[0] !== undefined ? `${word[0].toUpperCase()}${word.slice(1)}` : word))
    .join(' ')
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

/** Discovers all local playlists from the music folder. */
export function discoverLocalPlaylists(): Playlist[] {
  const byPlaylist = new Map<string, LocalTrack[]>()

  for (const [path, url] of Object.entries(audioUrls)) {
    const relative = toPosix(path).slice(MUSIC_PREFIX.length)
    const segments = relative.split('/')
    const fileName = segments.at(-1) ?? ''
    const baseName = fileName.replace(/\.[^.]+$/, '')
    const folder = segments.length > 1 ? (segments[0] ?? 'Music') : 'Music'
    const playlistName = prettify(folder)
    const basePath = toPosix(path).replace(/\.[^.]+$/, '')

    const track: LocalTrack = {
      id: `local:${relative}`,
      kind: 'local',
      title: prettify(baseName),
      playlist: playlistName,
      url
    }
    const artUrl = findArtUrl(basePath)
    if (artUrl !== undefined) {
      track.artUrl = artUrl
    }

    const tracks = byPlaylist.get(playlistName)
    if (tracks === undefined) {
      byPlaylist.set(playlistName, [track])
    } else {
      tracks.push(track)
    }
  }

  return [...byPlaylist.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, tracks]) => ({
      name,
      tracks: [...tracks].sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { numeric: true })
      )
    }))
}
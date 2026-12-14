import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Group, Select, Text, TextInput, Title } from '@mantine/core'

import { NowPlaying } from './components/NowPlaying'
import { TrackGrid } from './components/TrackGrid'
import { VolumeControl } from './components/VolumeControl'
import { prettify } from './lib/format'
import { discoverLocalPlaylists } from './lib/music'
import type { AudioUrlTrack, Playlist, Track, YouTubeTrack } from './lib/types'
import {
  fetchYouTubeTitle,
  loadYouTubeTracks,
  parseYouTubeUrl,
  YOUTUBE_PLAYLIST_NAME
} from './lib/youtube'
import { INITIAL_PLAYER_STATE } from './player/audioEngine'
import { useAudioPlayer, useYouTubePlayer } from './player/usePlayer'

const TEMPORARY_PLAYLIST_NAME = 'Temporary'
const AUDIO_URL_PATTERN = /\.(mp3|ogg|oga|flac|wav|m4a|webm|opus)(\?.*)?$/i

function titleFromAudioUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl)
    const segment = url.pathname.split('/').filter(Boolean).at(-1) ?? 'audio'
    const decoded = decodeURIComponent(segment).replace(/\.[^.]+$/, '')
    return prettify(decoded)
  } catch {
    return 'Audio'
  }
}

function App() {
  const localPlaylists = useMemo(() => discoverLocalPlaylists(), [])
  const [youtubeTracks, setYouTubeTracks] = useState<YouTubeTrack[]>(() => loadYouTubeTracks())
  const [temporaryTracks, setTemporaryTracks] = useState<Track[]>([])
  const [selectedPlaylist, setSelectedPlaylist] = useState<string | null>(
    localPlaylists[0]?.name ?? null
  )
  const [playerState, setPlayerState] = useState(INITIAL_PLAYER_STATE)
  const [newUrl, setNewUrl] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [isAdding, setIsAdding] = useState(false)

  const audioEngineRef = useAudioPlayer(setPlayerState)
  const ytContainerRef = useRef<HTMLDivElement>(null)
  const ytEngineRef = useYouTubePlayer(setPlayerState, ytContainerRef)

  // Crossfade: when one engine starts a track, the other one fades out.
  useEffect(() => {
    audioEngineRef.current?.setCrossfadeTarget(() => ytEngineRef.current?.fadeOut())
    ytEngineRef.current?.setCrossfadeTarget(() => audioEngineRef.current?.fadeOut())
  }, [audioEngineRef, ytEngineRef])

  // Resolve the real titles of the YouTube playlist (once, at startup).
  useEffect(() => {
    let cancelled = false
    void Promise.all(
      loadYouTubeTracks().map(async (track) => ({
        ...track,
        title: await fetchYouTubeTitle(track.videoId)
      }))
    ).then((tracks) => {
      if (!cancelled) {
        setYouTubeTracks(tracks)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const playlists = useMemo<Playlist[]>(() => {
    const all: Playlist[] = [...localPlaylists]
    if (youtubeTracks.length > 0) {
      all.push({ name: YOUTUBE_PLAYLIST_NAME, tracks: youtubeTracks })
    }
    if (temporaryTracks.length > 0) {
      all.push({ name: TEMPORARY_PLAYLIST_NAME, tracks: temporaryTracks })
    }
    return all
  }, [localPlaylists, youtubeTracks, temporaryTracks])

  const currentPlaylist = playlists.find((p) => p.name === selectedPlaylist) ?? null
  const progress = playerState.duration > 0 ? playerState.currentTime / playerState.duration : 0

  const handleSelect = (track: Track) => {
    if (track.kind === 'youtube') {
      ytEngineRef.current?.play(track)
    } else {
      audioEngineRef.current?.play(track)
    }
  }

  const handleStop = () => {
    audioEngineRef.current?.stop()
    ytEngineRef.current?.stop()
  }

  const handleVolume = (level: number) => {
    audioEngineRef.current?.setVolume(level)
    ytEngineRef.current?.setVolume(level)
  }

  const handleSeek = (time: number) => {
    if (playerState.current?.kind === 'youtube') {
      ytEngineRef.current?.seek(time)
    } else {
      audioEngineRef.current?.seek(time)
    }
  }

  const handleAdd = async () => {
    const trimmed = newUrl.trim()
    if (trimmed === '' || isAdding) {
      return
    }
    setAddError(null)

    const youtube = parseYouTubeUrl(trimmed)
    if (youtube !== null) {
      setIsAdding(true)
      const title = await fetchYouTubeTitle(youtube.videoId)
      const track: YouTubeTrack = {
        id: `youtube:${youtube.videoId}`,
        kind: 'youtube',
        videoId: youtube.videoId,
        startSeconds: youtube.startSeconds,
        title,
        playlist: YOUTUBE_PLAYLIST_NAME,
        chapters: []
      }
      setTemporaryTracks((prev) => [...prev, track])
      setSelectedPlaylist(YOUTUBE_PLAYLIST_NAME)
      ytEngineRef.current?.play(track)
      setNewUrl('')
      setIsAdding(false)
      return
    }

    let parsedUrl: URL
    try {
      parsedUrl = new URL(trimmed)
    } catch {
      setAddError('Not a valid URL')
      return
    }
    if (!AUDIO_URL_PATTERN.test(parsedUrl.pathname)) {
      setAddError('Not a YouTube or audio file URL')
      return
    }
    const track: AudioUrlTrack = {
      id: `url:${trimmed}`,
      kind: 'audio-url',
      url: trimmed,
      title: titleFromAudioUrl(trimmed),
      playlist: TEMPORARY_PLAYLIST_NAME
    }
    setTemporaryTracks((prev) => [...prev, track])
    setSelectedPlaylist(TEMPORARY_PLAYLIST_NAME)
    audioEngineRef.current?.play(track)
    setNewUrl('')
  }

  return (
    <div className={"app"}>
      <header className={"app-header"}>
        <Group gap={"sm"} align={"center"}>
          <Title order={2} fw={600}>
            Sound control for OpenSpace
          </Title>
          <Select
            aria-label={"Playlist"}
            data={playlists.map((p) => p.name)}
            value={selectedPlaylist}
            onChange={setSelectedPlaylist}
            className={"playlist-select"}
          />
        </Group>
      </header>
      <main className={"app-main"}>
        <Group gap={"sm"} wrap={"nowrap"}>
          <TextInput
            aria-label={"Add track"}
            placeholder={"YouTube URL or direct audio URL"}
            value={newUrl}
            onChange={(event) => setNewUrl(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                void handleAdd()
              }
            }}
            className={"add-track-input"}
          />
          <Button onClick={() => void handleAdd()} loading={isAdding}>
            Add
          </Button>
        </Group>
        {addError !== null && (
          <Text size={"xs"} c={"red"}>
            {addError}
          </Text>
        )}
        <NowPlaying
          track={playerState.current}
          isPlaying={playerState.isPlaying}
          isLoading={playerState.isLoading}
          error={playerState.error}
          currentTime={playerState.currentTime}
          duration={playerState.duration}
          onSeek={handleSeek}
          onStop={handleStop}
        />
        <TrackGrid
          tracks={currentPlaylist?.tracks ?? []}
          activeId={playerState.current?.id ?? null}
          loadingId={playerState.isLoading ? (playerState.current?.id ?? null) : null}
          progress={progress}
          onSelect={handleSelect}
        />
      </main>
      <aside className={"app-volume"} aria-label={"Volume control"}>
        <VolumeControl volume={playerState.volume} onChange={handleVolume} />
      </aside>
      <div className={"youtube-host"} ref={ytContainerRef} aria-hidden={"true"} />
    </div>
  )
}

export default App
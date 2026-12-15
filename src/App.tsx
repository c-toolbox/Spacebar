import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActionIcon,
  Button,
  Group,
  Tabs,
  Text,
  TextInput,
} from '@mantine/core'
import { IconSettings } from '@tabler/icons-react'

import { PasswordGate } from './components/PasswordGate'
import { PlayerBar } from './components/PlayerBar'
import { QueuePanel } from './components/QueuePanel'
import { SettingsModal } from './components/SettingsModal'
import { TrackGrid } from './components/TrackGrid'
import { VolumeControl } from './components/VolumeControl'
import { VolumeMeter } from './components/VolumeMeter'
import { fetchAudioTitle } from './lib/audioMeta'
import { prettify } from './lib/format'
import { discoverLocalPlaylists } from './lib/music'
import { useSettings } from './lib/settings'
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
const REQUIRED_PASSWORD = (import.meta.env['VITE_PASSWORD'] as string | undefined) ?? ''
const AUTH_STORAGE_KEY = 'openspace-music-auth'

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

function MusicApp() {
  const localPlaylists = useMemo(() => discoverLocalPlaylists(), [])
  const [youtubeTracks, setYouTubeTracks] = useState<YouTubeTrack[]>(() =>
    loadYouTubeTracks()
  )
  const [temporaryTracks, setTemporaryTracks] = useState<Track[]>([])
  const [selectedPlaylist, setSelectedPlaylist] = useState<string | null>(
    localPlaylists[0]?.name ?? null
  )
  const [playerState, setPlayerState] = useState(INITIAL_PLAYER_STATE)
  const [newUrl, setNewUrl] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [queue, setQueue] = useState<Track[]>([])
  const { settings, settingsRef, update } = useSettings()

  const audioEngineRef = useAudioPlayer(setPlayerState)
  const ytContainerRef = useRef<HTMLDivElement>(null)
  const ytEngineRef = useYouTubePlayer(setPlayerState, ytContainerRef)
  const historyRef = useRef<Track[]>([])
  const currentRef = useRef<Track | null>(null)

  // Crossfade: when one engine starts a track, the other one fades out.
  useEffect(() => {
    audioEngineRef.current?.setCrossfadeTarget(() => ytEngineRef.current?.fadeOut())
    ytEngineRef.current?.setCrossfadeTarget(() => audioEngineRef.current?.fadeOut())
  }, [audioEngineRef, ytEngineRef])

  // Keep the engines in sync with the player settings.
  useEffect(() => {
    audioEngineRef.current?.updateSettings(settings)
    ytEngineRef.current?.updateSettings(settings)
  }, [settings, audioEngineRef, ytEngineRef])

  useEffect(() => {
    currentRef.current = playerState.current
  }, [playerState])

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

  const playTrack = (track: Track) => {
    if (track.kind === 'youtube') {
      ytEngineRef.current?.play(track)
    } else {
      audioEngineRef.current?.play(track)
    }
  }

  /** Starts a track and fills the queue with the rest of its context list. */
  const startTrack = (track: Track, context: Track[]) => {
    const index = context.findIndex((t) => t.id === track.id)
    setQueue(index >= 0 ? context.slice(index + 1) : [])
    historyRef.current = index > 0 ? context.slice(0, index) : []
    playTrack(track)
  }

  const handleSelect = (track: Track) => {
    const context = currentPlaylist?.tracks ?? []
    startTrack(track, context)
  }

  const handleAddToQueue = (track: Track) => {
    if (queue.some((t) => t.id === track.id)) {
      setAddError('Already in the queue')
      return
    }
    setAddError(null)
    setQueue((prev) => [...prev, track])
  }

  const handleRemoveFromQueue = (id: string) => {
    setQueue((prev) => prev.filter((t) => t.id !== id))
  }

  const handleMoveInQueue = (index: number, direction: -1 | 1) => {
    setQueue((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.length) {
        return prev
      }
      const next = [...prev]
      const item = next[index]
      if (item === undefined) {
        return prev
      }
      next[index] = next[target] as Track
      next[target] = item
      return next
    })
  }

  const handleJumpTo = (track: Track) => {
    const {current} = playerState
    if (current !== null && current.id !== track.id) {
      historyRef.current = [...historyRef.current, current]
    }
    setQueue((prev) => prev.filter((t) => t.id !== track.id))
    playTrack(track)
  }

  const handleNext = () => {
    const [head] = queue
    if (head === undefined) {
      return
    }
    const {current} = playerState
    if (current !== null) {
      historyRef.current = [...historyRef.current, current]
    }
    setQueue((prev) => prev.slice(1))
    playTrack(head)
  }

  const handlePrev = () => {
    const isYouTube = playerState.current?.kind === 'youtube'
    const engine = isYouTube ? ytEngineRef.current : audioEngineRef.current
    if (playerState.currentTime > 3) {
      engine?.seek(0)
      return
    }
    const history = historyRef.current
    const previous = history[history.length - 1]
    if (previous === undefined) {
      engine?.seek(0)
      return
    }
    historyRef.current = history.slice(0, -1)
    const {current} = playerState
    if (current !== null) {
      setQueue((prev) => [current, ...prev])
    }
    playTrack(previous)
  }

  const handlePlayPause = () => {
    const isYouTube = playerState.current?.kind === 'youtube'
    const engine = isYouTube ? ytEngineRef.current : audioEngineRef.current
    if (playerState.isPlaying) {
      engine?.pause()
    } else if (playerState.current !== null) {
      engine?.resume()
    } else {
      const playlist = currentPlaylist
      const first = playlist?.tracks[0]
      if (playlist !== null && first !== undefined) {
        startTrack(first, playlist.tracks)
      }
    }
  }

  const handleStop = () => {
    audioEngineRef.current?.stop()
    ytEngineRef.current?.stop()
    setQueue([])
    historyRef.current = []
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

  // Track end: loop (setting) or advance the queue.
  const handleNextRef = useRef<() => void>(() => {})
  useEffect(() => {
    handleNextRef.current = handleNext
  })
  const handleEndedRef = useRef<() => void>(() => {})
  useEffect(() => {
    handleEndedRef.current = () => {
      if (settingsRef.current.loop) {
        if (currentRef.current?.kind === 'youtube') {
          ytEngineRef.current?.restart()
        } else {
          audioEngineRef.current?.restart()
        }
      } else {
        handleNextRef.current()
      }
    }
  })
  useEffect(() => {
    audioEngineRef.current?.setOnEnded(() => handleEndedRef.current())
    ytEngineRef.current?.setOnEnded(() => handleEndedRef.current())
  }, [audioEngineRef, ytEngineRef])

  // Live output level for the VU meter (null → pulse mode, e.g. YouTube).
  const getLevel = useCallback((): number | null => {
    const {current} = currentRef
    if (current === null || current.kind === 'youtube') {
      return null
    }
    return audioEngineRef.current?.getLevel() ?? 0
  }, [audioEngineRef])

  const handleAdd = async () => {
    const trimmed = newUrl.trim()
    if (trimmed === '' || isAdding) {
      return
    }
    setAddError(null)

    const youtube = parseYouTubeUrl(trimmed)
    if (youtube !== null) {
      const id = `youtube:${youtube.videoId}`
      if (
        youtubeTracks.some((t) => t.id === id) ||
        temporaryTracks.some((t) => t.id === id)
      ) {
        setAddError('That video is already in the list')
        return
      }
      setIsAdding(true)
      const title = await fetchYouTubeTitle(youtube.videoId)
      const track: YouTubeTrack = {
        id,
        kind: 'youtube',
        videoId: youtube.videoId,
        startSeconds: youtube.startSeconds,
        title,
        playlist: YOUTUBE_PLAYLIST_NAME,
        chapters: []
      }
      setTemporaryTracks((prev) => [...prev, track])
      setSelectedPlaylist(YOUTUBE_PLAYLIST_NAME)
      playTrack(track)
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
    const id = `url:${trimmed}`
    if (temporaryTracks.some((t) => t.id === id)) {
      setAddError('That URL is already in the list')
      return
    }
    setIsAdding(true)
    // Prefer the embedded metadata title, fall back to the file name.
    const metaTitle = await fetchAudioTitle(trimmed)
    const track: AudioUrlTrack = {
      id,
      kind: 'audio-url',
      url: trimmed,
      title: metaTitle ?? titleFromAudioUrl(trimmed),
      playlist: TEMPORARY_PLAYLIST_NAME
    }
    setTemporaryTracks((prev) => [...prev, track])
    setSelectedPlaylist(TEMPORARY_PLAYLIST_NAME)
    playTrack(track)
    setNewUrl('')
    setIsAdding(false)
  }

  return (
    <div className={"app"}>
      <header className={"app-header"}>
        <Tabs
          value={selectedPlaylist}
          onChange={(value) => {
            if (value !== null) {
              setSelectedPlaylist(value)
            }
          }}
          className={"playlist-tabs"}
          aria-label={"Playlists"}
        >
          <Tabs.List>
            {playlists.map((playlist) => (
              <Tabs.Tab key={playlist.name} value={playlist.name}>
                {playlist.name}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs>
        <Group gap={"sm"} align={"center"} className={"header-actions"}>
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
          <ActionIcon
            variant={"subtle"}
            size={"lg"}
            onClick={() => setSettingsOpen(true)}
            aria-label={"Player settings"}
          >
            <IconSettings size={20} />
          </ActionIcon>
        </Group>
      </header>
      <main className={"app-main"}>
        {addError !== null && (
          <Text size={"xs"} c={"red"}>
            {addError}
          </Text>
        )}
        <TrackGrid
          tracks={currentPlaylist?.tracks ?? []}
          activeId={playerState.current?.id ?? null}
          loadingId={playerState.isLoading ? (playerState.current?.id ?? null) : null}
          progress={progress}
          onSelect={handleSelect}
          onQueue={handleAddToQueue}
        />
        <QueuePanel
          items={queue}
          onJump={handleJumpTo}
          onRemove={handleRemoveFromQueue}
          onMove={handleMoveInQueue}
        />
      </main>
      <PlayerBar
        track={playerState.current}
        isPlaying={playerState.isPlaying}
        isLoading={playerState.isLoading}
        error={playerState.error}
        currentTime={playerState.currentTime}
        duration={playerState.duration}
        onPlayPause={handlePlayPause}
        onNext={handleNext}
        onPrev={handlePrev}
        onStop={handleStop}
        onSeek={handleSeek}
      />
      <aside className={"app-volume"} aria-label={"Volume control"}>
        <VolumeControl volume={playerState.volume} onChange={handleVolume} />
        <VolumeMeter getLevel={getLevel} isPlaying={playerState.isPlaying} />
      </aside>
      <SettingsModal
        opened={settingsOpen}
        settings={settings}
        onChange={update}
        onClose={() => setSettingsOpen(false)}
      />
      <div className={"youtube-host"} ref={ytContainerRef} aria-hidden={"true"} />
    </div>
  )
}

function App() {
  const [unlocked, setUnlocked] = useState(
    () =>
      REQUIRED_PASSWORD === '' || sessionStorage.getItem(AUTH_STORAGE_KEY) === 'granted'
  )

  if (REQUIRED_PASSWORD !== '' && !unlocked) {
    return <PasswordGate password={REQUIRED_PASSWORD} onSuccess={() => setUnlocked(true)} />
  }
  return <MusicApp />
}

export default App
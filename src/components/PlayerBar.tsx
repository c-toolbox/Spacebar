import { useEffect, useRef } from 'react'
import {
  ActionIcon,
  Group,
  Text,
} from '@mantine/core'
import {
  IconMusic,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerSkipBack,
  IconPlayerSkipForward,
  IconPlayerStop,
} from '@tabler/icons-react'

import { formatTime } from '../lib/format'
import type { Chapter, Track } from '../lib/types'

interface PlayerBarProps {
  track: Track | null
  isPlaying: boolean
  isLoading: boolean
  error: string | null
  currentTime: number
  duration: number
  onPlayPause: () => void
  onNext: () => void
  onPrev: () => void
  onStop: () => void
  onSeek: (time: number) => void
}

/**
 * Spotify-style bottom bar: track info, transport controls (prev /
 * play-pause / next) and a full-width seek slider with chapter markers.
 *
 * While a new track is loading the slider shows an indeterminate animation
 * instead of snapping back to 0, which avoids the timeline flicker.
 */
export function PlayerBar({
  track,
  isPlaying,
  isLoading,
  error,
  currentTime,
  duration,
  onPlayPause,
  onNext,
  onPrev,
  onStop,
  onSeek
}: PlayerBarProps) {
  const seekRef = useRef<HTMLInputElement>(null)
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0

  // Keep the WebKit fill in sync with playback (driven by a live value).
  useEffect(() => {
    seekRef.current?.style.setProperty('--seek-progress', `${progress}%`)
  }, [progress])

  const chapters: Chapter[] =
    track !== null && track.kind !== 'audio-url' ? (track.chapters ?? []) : []
  const currentChapter =
    chapters.find((c) => c.time <= currentTime + 0.5) ?? undefined

  return (
    <div className={"playerbar"}>
      <div className={"playerbar-info"}>
        <span className={"playerbar-art"}>
          {track?.kind === 'local' && track.artUrl !== undefined ? (
            <img src={track.artUrl} alt={""} />
          ) : (
            <IconMusic size={20} />
          )}
        </span>
        <div className={"playerbar-meta"}>
          <Text fw={600} size={"sm"} truncate>
            {track?.title ?? 'Nothing playing'}
          </Text>
          <Text size={"xs"} c={"dimmed"} truncate>
            {currentChapter !== undefined
              ? `${currentChapter.title} · ${track?.playlist ?? ''}`
              : (track?.playlist ?? 'Select a track to start')}
          </Text>
        </div>
      </div>

      <div className={"playerbar-center"}>
        <Group gap={"sm"} justify={"center"}>
          <ActionIcon variant={"subtle"} size={"lg"} onClick={onPrev} aria-label={"Previous track"}>
            <IconPlayerSkipBack size={18} />
          </ActionIcon>
          <ActionIcon
            variant={"filled"}
            color={"blue"}
            size={"lg"}
            onClick={onPlayPause}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <IconPlayerPause size={20} /> : <IconPlayerPlay size={20} />}
          </ActionIcon>
          <ActionIcon variant={"subtle"} size={"lg"} onClick={onNext} aria-label={"Next track"}>
            <IconPlayerSkipForward size={18} />
          </ActionIcon>
          <ActionIcon
            variant={"subtle"}
            size={"md"}
            onClick={onStop}
            aria-label={"Stop"}
            title={"Stop"}
          >
            <IconPlayerStop size={14} />
          </ActionIcon>
        </Group>
        <div className={"playerbar-seek"}>
          <Text size={"xs"} c={"dimmed"} className={"playerbar-time"}>
            {formatTime(currentTime)}
          </Text>
          <div className={"seek-wrap"}>
            {duration > 0 &&
              chapters.map((chapter, i) => (
                <button
                  key={`${chapter.time}-${i}`}
                  type={"button"}
                  className={"seek-chapter"}
                  style={{ insetInlineStart: `${(chapter.time / duration) * 100}%` }}
                  onClick={() => onSeek(chapter.time)}
                  title={chapter.title}
                  aria-label={`Jump to chapter: ${chapter.title}`}
                />
              ))}
            <input
              ref={seekRef}
              className={`seek-slider${isLoading ? ' seek-slider--loading' : ''}`}
              type={"range"}
              min={0}
              max={Math.max(duration, 0.1)}
              step={0.1}
              value={Math.min(currentTime, duration)}
              onChange={(event) => onSeek(Number(event.target.value))}
              aria-label={"Seek"}
            />
          </div>
          <Text size={"xs"} c={"dimmed"} className={"playerbar-time"}>
            {formatTime(duration)}
          </Text>
        </div>
      </div>

      <div className={"playerbar-right"}>
        {error !== null && (
          <Text size={"xs"} c={"red"} truncate>
            {error}
          </Text>
        )}
      </div>
    </div>
  )
}
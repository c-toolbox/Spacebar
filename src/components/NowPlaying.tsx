import { useEffect, useRef } from 'react'
import { Badge, Button, Group, Text } from '@mantine/core'

import { formatTime } from '../lib/format'
import type { Track } from '../lib/types'

interface NowPlayingProps {
  track: Track | null
  isPlaying: boolean
  isLoading: boolean
  error: string | null
  currentTime: number
  duration: number
  onSeek: (time: number) => void
  onStop: () => void
}

/**
 * The "now playing" bar: track title, a seek slider (native range input)
 * with elapsed/total time, and a stop button.
 */
export function NowPlaying({
  track,
  isPlaying,
  isLoading,
  error,
  currentTime,
  duration,
  onSeek,
  onStop
}: NowPlayingProps) {
  const seekRef = useRef<HTMLInputElement>(null)
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0

  // Keep the WebKit fill in sync with playback (the slider guide recommends
  // driving the fill from the live value via a custom property).
  useEffect(() => {
    seekRef.current?.style.setProperty('--seek-progress', `${progress}%`)
  }, [progress])

  if (track === null) {
    return (
      <div className={"now-playing"}>
        <Text c={"dimmed"}>Select a track to start playing</Text>
      </div>
    )
  }

  return (
    <div className={"now-playing"}>
      <Group gap={"sm"} wrap={"nowrap"} align={"center"} className={"now-playing-head"}>
        <Text fw={600} truncate>
          {track.title}
        </Text>
        <Badge variant={"subtle"}>{track.playlist}</Badge>
        {isLoading && <Text size={"xs"} c={"dimmed"}>Loading…</Text>}
        {error !== null && <Text size={"xs"} c={"red"} component={"span"}>
          {error}
        </Text>}
        <Button
          variant={"subtle"}
          color={"red"}
          size={"xs"}
          onClick={onStop}
          disabled={!isPlaying}
          className={"now-playing-stop"}
        >
          Stop
        </Button>
      </Group>
      <div className={"now-playing-bar"}>
        <Text size={"xs"} c={"dimmed"} ta={"right"}>
          {formatTime(currentTime)}
        </Text>
        <input
          ref={seekRef}
          className={"seek-slider"}
          type={"range"}
          min={0}
          max={Math.max(duration, 0.1)}
          step={0.1}
          value={Math.min(currentTime, duration)}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label={"Seek"}
          disabled={duration <= 0}
        />
        <Text size={"xs"} c={"dimmed"}>
          {formatTime(duration)}
        </Text>
      </div>
    </div>
  )
}
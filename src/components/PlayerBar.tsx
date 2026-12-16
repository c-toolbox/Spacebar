import {
  ActionIcon,
  Box,
  Group,
  Image,
  Slider,
  Stack,
  Text,
  Tooltip
} from '@mantine/core';

import {
  MusicIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  StopIcon
} from '../icons';
import { formatTime } from '../lib/format';
import type { Chapter, Track } from '../lib/types';

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  loop: boolean;
  onToggleLoop: () => void;
  onPlayPause: () => void;
  onNext: () => void;
  onPrev: () => void;
  onStop: () => void;
  onSeek: (time: number) => void;
}

/**
 * Spotify-style bottom bar: track info, transport controls (prev /
 * play-pause / next / stop / loop) and a full-width seek slider with
 * chapter markers.
 *
 * While a new track is loading the slider shows an indeterminate sweep
 * instead of snapping back to 0, which avoids the timeline flicker.
 */
export function PlayerBar({
  track,
  isPlaying,
  isLoading,
  error,
  currentTime,
  duration,
  loop,
  onToggleLoop,
  onPlayPause,
  onNext,
  onPrev,
  onStop,
  onSeek
}: PlayerBarProps) {
  const chapters: Chapter[] =
    track !== null && track.kind !== 'audio-url' ? (track.chapters ?? []) : [];
  const currentChapter = chapters.find((c) => c.time <= currentTime + 0.5) ?? undefined;

  return (
    <Box component={'footer'} className={'playerbar'}>
      <Group gap={'md'} align={'center'} wrap={'nowrap'} style={{ minWidth: 0 }}>
        <Box
          component={'span'}
          style={{
            display: 'grid',
            placeItems: 'center',
            inlineSize: 48,
            blockSize: 48,
            flex: 'none',
            borderRadius: 8,
            overflow: 'hidden',
            backgroundColor: 'var(--mantine-color-dark-6)',
            color: 'var(--mantine-color-dark-2)'
          }}
        >
          {track !== null && track.artUrl !== undefined ? (
            <Image src={track.artUrl} alt={''} fit={'cover'} w={'100%'} h={'100%'} />
          ) : (
            <MusicIcon size={20} />
          )}
        </Box>
        <Box style={{ minWidth: 0 }}>
          <Text fw={600} size={'sm'} truncate>
            {track?.title ?? 'Nothing playing'}
          </Text>
          <Text size={'xs'} c={'dimmed'} truncate>
            {currentChapter !== undefined
              ? `${currentChapter.title} · ${track?.playlist ?? ''}`
              : (track?.playlist ?? 'Select a track to start')}
          </Text>
        </Box>
      </Group>

      <Stack gap={4} style={{ minWidth: 0 }}>
        <Group gap={'sm'} justify={'center'} wrap={'nowrap'}>
          <Tooltip label={'Previous'}>
            <ActionIcon
              variant={'subtle'}
              size={'lg'}
              onClick={onPrev}
              aria-label={'Previous track'}
            >
              <PrevIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={isPlaying ? 'Pause' : 'Play'}>
            <ActionIcon
              variant={'filled'}
              color={'blue'}
              size={'lg'}
              onClick={onPlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={'Next'}>
            <ActionIcon
              variant={'subtle'}
              size={'lg'}
              onClick={onNext}
              aria-label={'Next track'}
            >
              <NextIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={'Stop'}>
            <ActionIcon
              variant={'subtle'}
              size={'md'}
              onClick={onStop}
              aria-label={'Stop'}
            >
              <StopIcon size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={loop ? 'Loop: on' : 'Loop: off'}>
            <ActionIcon
              variant={loop ? 'light' : 'subtle'}
              color={loop ? 'blue' : 'gray'}
              size={'md'}
              onClick={onToggleLoop}
              aria-pressed={loop}
              aria-label={'Loop track'}
            >
              <RepeatIcon size={15} />
            </ActionIcon>
          </Tooltip>
        </Group>

        <Group gap={'sm'} align={'center'} wrap={'nowrap'}>
          <Text
            size={'xs'}
            c={'dimmed'}
            style={{
              minInlineSize: '3.2rem',
              textAlign: 'center',
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            {formatTime(currentTime)}
          </Text>
          <Box pos={'relative'} style={{ flex: 1, minWidth: 0 }}>
            {duration > 0 &&
              chapters.map((chapter, i) => (
                <Tooltip
                  key={`${chapter.time}-${i}`}
                  label={chapter.title}
                  position={'top'}
                >
                  <ActionIcon
                    variant={'default'}
                    size={'xs'}
                    onClick={() => onSeek(chapter.time)}
                    aria-label={`Jump to chapter: ${chapter.title}`}
                    style={{
                      position: 'absolute',
                      top: '50%',
                      translate: '-50% -50%',
                      insetInlineStart: `${(chapter.time / duration) * 100}%`,
                      width: 12,
                      height: 12,
                      padding: 0,
                      borderRadius: '50%',
                      backgroundColor: 'var(--mantine-color-dark-2)',
                      border: '1px solid var(--mantine-color-dark-9)',
                      zIndex: 1
                    }}
                  />
                </Tooltip>
              ))}
            <Slider
              value={Math.min(currentTime, duration)}
              min={0}
              max={Math.max(duration, 0.1)}
              step={0.1}
              onChange={(value) => onSeek(value)}
              label={null}
              aria-label={'Seek'}
              styles={{
                track: { height: 6, borderRadius: 999 },
                thumb: { width: 14, height: 14 }
              }}
            />
            {isLoading && <Box className={'seek-loading'} aria-hidden />}
          </Box>
          <Text
            size={'xs'}
            c={'dimmed'}
            style={{
              minInlineSize: '3.2rem',
              textAlign: 'center',
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            {formatTime(duration)}
          </Text>
        </Group>
      </Stack>

      <Box style={{ display: 'flex', justifyContent: 'flex-end', minWidth: 0 }}>
        {error !== null && (
          <Text size={'xs'} c={'red'} truncate>
            {error}
          </Text>
        )}
      </Box>
    </Box>
  );
}

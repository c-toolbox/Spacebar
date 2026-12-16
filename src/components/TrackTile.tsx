import { useState } from 'react';
import { ActionIcon, Box, Image, Loader, Progress, Text, Tooltip } from '@mantine/core';
import { useHover } from '@mantine/hooks';

import { AddIcon, MusicIcon } from '../icons';
import type { Track } from '../lib/types';

interface TrackTileProps {
  track: Track;
  isActive: boolean;
  isLoading: boolean;
  /** 0–1, only rendered while active. */
  progress: number;
  onSelect: (track: Track) => void;
  onQueue?: ((track: Track) => void) | undefined;
}

/**
 * A square track button with the title always visible on a gradient
 * overlay. Inactive tiles are dimmed (like the original site); the active
 * tile shows a progress bar along its bottom edge. A "+" button in the top
 * corner adds the track to the queue; shift-clicking anywhere on the tile
 * does the same.
 */
export function TrackTile({
  track,
  isActive,
  isLoading,
  progress,
  onSelect,
  onQueue
}: TrackTileProps) {
  const { hovered, ref: tileRef } = useHover();
  // The artwork (local image or YouTube thumbnail) can fail to load, e.g.
  // offline; fall back to the music icon then.
  const [artFailed, setArtFailed] = useState(false);

  return (
    <Box pos={'relative'} style={{ aspectRatio: '1' }}>
      <Box
        component={'button'}
        type={'button'}
        ref={tileRef}
        onClick={(event) => {
          // Shift-click anywhere on the tile queues the track.
          if (event.shiftKey && onQueue !== undefined) {
            onQueue(track);
            return;
          }
          onSelect(track);
        }}
        aria-pressed={isActive}
        aria-label={track.title}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          padding: 0,
          border: `2px solid ${
            isActive ? 'var(--mantine-color-blue-filled)' : 'transparent'
          }`,
          borderRadius: 8,
          overflow: 'hidden',
          backgroundColor: 'var(--mantine-color-dark-7)',
          cursor: 'pointer',
          opacity: isActive ? 1 : hovered ? 0.85 : 0.4,
          transition: 'opacity 0.25s ease, border-color 0.25s ease'
        }}
      >
        {track.artUrl !== undefined && !artFailed ? (
          <Image
            src={track.artUrl}
            alt={''}
            fit={'cover'}
            w={'100%'}
            h={'100%'}
            loading={'lazy'}
            onError={() => setArtFailed(true)}
          />
        ) : (
          <Box
            component={'span'}
            w={'100%'}
            h={'100%'}
            display={'grid'}
            c={'dark.2'}
            style={{ placeItems: 'center' }}
          >
            <MusicIcon size={48} />
          </Box>
        )}
        <Box
          pos={'absolute'}
          bottom={0}
          left={0}
          right={0}
          p={'xs'}
          style={{
            height: '45%',
            display: 'flex',
            alignItems: 'flex-end',
            background: 'linear-gradient(to top, rgba(0, 0, 0, 0.85), transparent)'
          }}
        >
          <Text
            size={'sm'}
            fw={600}
            lineClamp={2}
            style={{ textShadow: '0 1px 3px rgba(0, 0, 0, 0.9)' }}
          >
            {track.title}
          </Text>
        </Box>
        {isActive && (
          <Progress
            value={Math.round(progress * 100)}
            size={6}
            radius={0}
            color={'blue'}
            style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }}
          />
        )}
        {isLoading && (
          <Box
            pos={'absolute'}
            inset={0}
            bg={'rgba(0, 0, 0, 0.45)'}
            display={'grid'}
            style={{ placeItems: 'center' }}
            aria-label={'Loading track'}
          >
            <Loader size={'sm'} color={'blue'} />
          </Box>
        )}
      </Box>
      {onQueue !== undefined && (
        <Tooltip label={'Add to queue (shift-click works too)'} position={'bottom-end'}>
          <ActionIcon
            variant={'default'}
            size={'md'}
            onClick={(event) => {
              event.stopPropagation();
              onQueue(track);
            }}
            aria-label={`Add ${track.title} to queue`}
            style={{ position: 'absolute', top: 8, right: 8, zIndex: 1 }}
          >
            <AddIcon size={18} />
          </ActionIcon>
        </Tooltip>
      )}
    </Box>
  );
}

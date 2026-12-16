import {
  ActionIcon,
  Box,
  Group,
  Image,
  Paper,
  ScrollArea,
  Stack,
  Text,
  Tooltip
} from '@mantine/core';

import { ArrowDownIcon, ArrowUpIcon, CloseIcon, MusicIcon } from '../icons';
import type { Track } from '../lib/types';

interface QueuePanelProps {
  items: Track[];
  onJump: (track: Track) => void;
  onRemove: (id: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
}

/**
 * The "up next" queue, always visible. Click an item to jump to it, reorder
 * with the arrows, or remove it.
 */
export function QueuePanel({ items, onJump, onRemove, onMove }: QueuePanelProps) {
  return (
    <Paper shadow={'xs'} radius={'md'} withBorder p={'sm'}>
      <Group justify={'space-between'} mb={'xs'}>
        <Text fw={600} size={'sm'}>
          Up next
        </Text>
        <Text size={'xs'} c={'dimmed'}>
          {items.length === 1 ? '1 track' : `${items.length} tracks`}
        </Text>
      </Group>
      {items.length === 0 ? (
        <Text size={'sm'} c={'dimmed'}>
          The queue is empty — play a track or use the + button on a tile to add tracks.
        </Text>
      ) : (
        <ScrollArea type={'scroll'} mah={320} offsetScrollbars>
          <Stack gap={2}>
            {items.map((track, index) => (
              <Group key={track.id} gap={'xs'} align={'center'} wrap={'nowrap'}>
                <Text
                  size={'xs'}
                  c={'dimmed'}
                  style={{
                    inlineSize: 18,
                    textAlign: 'end',
                    fontVariantNumeric: 'tabular-nums'
                  }}
                >
                  {index + 1}
                </Text>
                <Box
                  component={'button'}
                  type={'button'}
                  className={'queue-jump'}
                  flex={1}
                  miw={0}
                  p={'xs'}
                  pr={'sm'}
                  bdrs={'md'}
                  onClick={() => onJump(track)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    textAlign: 'start'
                  }}
                >
                  <Box
                    component={'span'}
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      inlineSize: 32,
                      blockSize: 32,
                      flex: 'none',
                      borderRadius: 6,
                      overflow: 'hidden',
                      backgroundColor: 'var(--mantine-color-dark-6)',
                      color: 'var(--mantine-color-dark-2)'
                    }}
                  >
                    {track.artUrl !== undefined ? (
                      <Image src={track.artUrl} alt={''} fit={'cover'} w={32} h={32} />
                    ) : (
                      <MusicIcon size={14} />
                    )}
                  </Box>
                  <Text size={'sm'} truncate>
                    {track.title}
                  </Text>
                </Box>
                <Group gap={2} wrap={'nowrap'}>
                  <Tooltip label={'Move up'}>
                    <ActionIcon
                      variant={'subtle'}
                      size={'sm'}
                      onClick={() => onMove(index, -1)}
                      disabled={index === 0}
                      aria-label={'Move up'}
                    >
                      <ArrowUpIcon size={14} />
                    </ActionIcon>
                  </Tooltip>
                  <Tooltip label={'Move down'}>
                    <ActionIcon
                      variant={'subtle'}
                      size={'sm'}
                      onClick={() => onMove(index, 1)}
                      disabled={index === items.length - 1}
                      aria-label={'Move down'}
                    >
                      <ArrowDownIcon size={14} />
                    </ActionIcon>
                  </Tooltip>
                  <Tooltip label={'Remove'}>
                    <ActionIcon
                      variant={'subtle'}
                      color={'red'}
                      size={'sm'}
                      onClick={() => onRemove(track.id)}
                      aria-label={`Remove ${track.title} from queue`}
                    >
                      <CloseIcon size={14} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              </Group>
            ))}
          </Stack>
        </ScrollArea>
      )}
    </Paper>
  );
}

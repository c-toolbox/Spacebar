import { ActionIcon, Group, Text } from '@mantine/core'
import {
  IconArrowDown,
  IconArrowUp,
  IconMusic,
  IconX,
} from '@tabler/icons-react'

import type { Track } from '../lib/types'

interface QueuePanelProps {
  items: Track[]
  onJump: (track: Track) => void
  onRemove: (id: string) => void
  onMove: (index: number, direction: -1 | 1) => void
}

/**
 * The "up next" queue: click an item to jump to it, reorder with the arrows,
 * or remove it.
 */
export function QueuePanel({ items, onJump, onRemove, onMove }: QueuePanelProps) {
  if (items.length === 0) {
    return null
  }
  return (
    <section className={"queue"} aria-label={"Queue"}>
      <div className={"queue-header"}>
        <Text fw={600} size={"sm"}>
          Up next
        </Text>
        <Text size={"xs"} c={"dimmed"}>
          {items.length} {items.length === 1 ? 'track' : 'tracks'}
        </Text>
      </div>
      <ul className={"queue-list"}>
        {items.map((track, index) => (
          <li key={track.id} className={"queue-item"}>
            <button type={"button"} className={"queue-item-jump"} onClick={() => onJump(track)}>
              <span className={"queue-item-thumb"}>
                {track.kind === 'local' && track.artUrl !== undefined ? (
                  <img src={track.artUrl} alt={""} />
                ) : (
                  <IconMusic size={14} />
                )}
              </span>
              <span className={"queue-item-title"}>{track.title}</span>
            </button>
            <Group gap={"xs"}>
              <ActionIcon
                variant={"subtle"}
                size={"sm"}
                onClick={() => onMove(index, -1)}
                disabled={index === 0}
                aria-label={"Move up"}
              >
                <IconArrowUp size={14} />
              </ActionIcon>
              <ActionIcon
                variant={"subtle"}
                size={"sm"}
                onClick={() => onMove(index, 1)}
                disabled={index === items.length - 1}
                aria-label={"Move down"}
              >
                <IconArrowDown size={14} />
              </ActionIcon>
              <ActionIcon
                variant={"subtle"}
                color={"red"}
                size={"sm"}
                onClick={() => onRemove(track.id)}
                aria-label={`Remove ${track.title} from queue`}
              >
                <IconX size={14} />
              </ActionIcon>
            </Group>
          </li>
        ))}
      </ul>
    </section>
  )
}
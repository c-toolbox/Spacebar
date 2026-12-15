import { Box, Text } from '@mantine/core'

import type { Track } from '../lib/types'

import { TrackTile } from './TrackTile'

interface TrackGridProps {
  tracks: Track[]
  activeId: string | null
  loadingId: string | null
  /** 0–1 progress of the active track. */
  progress: number
  onSelect: (track: Track) => void
  onQueue?: ((track: Track) => void) | undefined
}

/** Responsive grid of track tiles; columns are at least 250px wide. */
export function TrackGrid({
  tracks,
  activeId,
  loadingId,
  progress,
  onSelect,
  onQueue
}: TrackGridProps) {
  if (tracks.length === 0) {
    return (
      <Text size={"sm"} c={"dimmed"}>
        This playlist is empty — add a YouTube or audio URL above.
      </Text>
    )
  }
  return (
    <Box
      role={"list"}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
        gap: '0.75rem'
      }}
    >
      {tracks.map((track) => (
        <Box key={track.id} role={"listitem"}>
          <TrackTile
            track={track}
            isActive={track.id === activeId}
            isLoading={track.id === loadingId}
            progress={track.id === activeId ? progress : 0}
            onSelect={onSelect}
            onQueue={onQueue}
          />
        </Box>
      ))}
    </Box>
  )
}
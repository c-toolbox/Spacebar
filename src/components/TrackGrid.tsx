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

/** Responsive grid of track tiles; the column count adapts to the width. */
export function TrackGrid({
  tracks,
  activeId,
  loadingId,
  progress,
  onSelect,
  onQueue
}: TrackGridProps) {
  return (
    <ul className={"track-grid"} role={"list"}>
      {tracks.map((track) => (
        <li key={track.id}>
          <TrackTile
            track={track}
            isActive={track.id === activeId}
            isLoading={track.id === loadingId}
            progress={track.id === activeId ? progress : 0}
            onSelect={onSelect}
            onQueue={onQueue}
          />
        </li>
      ))}
    </ul>
  )
}
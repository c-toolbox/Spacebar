import { IconMusic } from '@tabler/icons-react'

import type { Track } from '../lib/types'

interface TrackTileProps {
  track: Track
  isActive: boolean
  isLoading: boolean
  /** 0–1, only rendered while active. */
  progress: number
  onSelect: (track: Track) => void
}

/**
 * A square track button. Inactive tiles are dimmed (like the original site);
 * the active tile shows a progress bar along its bottom edge.
 */
export function TrackTile({ track, isActive, isLoading, progress, onSelect }: TrackTileProps) {
  return (
    <button
      type={"button"}
      className={isActive ? 'track-tile track-tile--active' : 'track-tile'}
      onClick={() => onSelect(track)}
      aria-pressed={isActive}
      title={track.title}
    >
      <span className={"visually-hidden"}>{track.title}</span>
      {track.kind === 'local' && track.artUrl !== undefined ? (
        <img src={track.artUrl} alt={""} className={"track-tile-art"} />
      ) : (
        <span className={"track-tile-art track-tile-art--placeholder"}>
          <IconMusic size={40} />
        </span>
      )}
      {isActive && (
        <progress
          className={"track-tile-progress"}
          max={100}
          value={Math.round(progress * 100)}
        />
      )}
      {isLoading && <span className={"track-tile-loading"} aria-label={"Loading track"} />}
    </button>
  )
}
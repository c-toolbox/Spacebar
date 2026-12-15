import { IconMusic, IconPlus } from '@tabler/icons-react'

import type { Track } from '../lib/types'

interface TrackTileProps {
  track: Track
  isActive: boolean
  isLoading: boolean
  /** 0–1, only rendered while active. */
  progress: number
  onSelect: (track: Track) => void
  onQueue?: ((track: Track) => void) | undefined
}

/**
 * A square track button. Inactive tiles are dimmed (like the original site);
 * the active tile shows a progress bar along its bottom edge. A small "+"
 * button (revealed on hover/focus) adds the track to the queue.
 */
export function TrackTile({
  track,
  isActive,
  isLoading,
  progress,
  onSelect,
  onQueue
}: TrackTileProps) {
  return (
    <div className={isActive ? 'track-tile track-tile--active' : 'track-tile'}>
      <button
        type={"button"}
        className={"track-tile-main"}
        onClick={() => onSelect(track)}
        aria-pressed={isActive}
        title={track.title}
      >
        <span className={"visually-hidden"}>{track.title}</span>
        {track.kind === 'local' && track.artUrl !== undefined ? (
          <img src={track.artUrl} alt={""} className={"track-tile-art"} />
        ) : (
          <span className={"track-tile-art track-tile-art--placeholder"}>
            <IconMusic size={48} />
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
      {onQueue !== undefined && (
        <button
          type={"button"}
          className={"track-tile-queue"}
          onClick={() => onQueue(track)}
          aria-label={`Add ${track.title} to queue`}
          title={"Add to queue"}
        >
          <IconPlus size={14} />
        </button>
      )}
    </div>
  )
}
import { MAX_VOLUME_LEVEL } from '../player/audioEngine'

interface VolumeControlProps {
  volume: number
  onChange: (level: number) => void
}

/** N/L/M/H zone label, like the original site's level indicator. */
function zoneLabel(level: number): string {
  if (level === 0) {
    return 'N'
  }
  if (level <= 4) {
    return 'L'
  }
  if (level <= 7) {
    return 'M'
  }
  return 'H'
}

/**
 * Vertical 0–10 volume slider built on a native range input. The track is
 * painted with the original site's color zones: N (gray), L (green),
 * M (yellow-green) and H (yellow).
 */
export function VolumeControl({ volume, onChange }: VolumeControlProps) {
  return (
    <div className={"volume"}>
      <label className={"volume-label"} htmlFor={"volume-slider"}>
        Volume
      </label>
      <input
        id={"volume-slider"}
        className={"volume-slider"}
        type={"range"}
        min={0}
        max={MAX_VOLUME_LEVEL}
        step={1}
        value={volume}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-valuetext={`Level ${volume} of ${MAX_VOLUME_LEVEL} (${zoneLabel(volume)})`}
      />
      <output className={"volume-value"} htmlFor={"volume-slider"}>
        {zoneLabel(volume)}
      </output>
    </div>
  )
}
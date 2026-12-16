import { Box, Text } from '@mantine/core';

import { MAX_VOLUME_LEVEL } from '../player/audioEngine';

import { VolumeMeter } from './VolumeMeter';

interface VolumeControlProps {
  volume: number;
  onChange: (level: number) => void;
  /** Returns the current output level 0–1, or null when metering is unavailable. */
  getLevel: () => number | null;
}

/** N/L/M/H zone label, like the original site's level indicator. */
function zoneLabel(level: number): string {
  if (level === 0) {
    return 'N';
  }
  if (level <= 4) {
    return 'L';
  }
  if (level <= 7) {
    return 'M';
  }
  return 'H';
}

/**
 * dB reference lines for the squared 0–10 scale:
 * dB = 20 · log10(level / 10).
 */
const DB_TICKS = [
  { level: 10, label: '0 dB' },
  { level: 6, label: '-4 dB' },
  { level: 4, label: '-8 dB' },
  { level: 2, label: '-14 dB' },
  { level: 1, label: '-20 dB' }
] as const;

/**
 * Volume column: a vertical 0–10 slider built on a native range input. The
 * track is painted with the original site's color zones: N (gray), L
 * (green), M (yellow-green) and H (yellow). A dB scale runs along the left
 * edge, and the live output meter is overlaid on the track as a darkened
 * fill (see VolumeMeter).
 */
export function VolumeControl({ volume, onChange, getLevel }: VolumeControlProps) {
  return (
    <Box
      component={'section'}
      aria-label={'Volume control'}
      w={'100%'}
      display={'flex'}
      style={{ flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}
    >
      <Text size={'xs'} fw={600} tt={'uppercase'} lts={'0.1em'} c={'dimmed'}>
        Volume
      </Text>
      <div className={'volume-scale-row'}>
        <div className={'volume-scale'} aria-hidden={'true'}>
          {DB_TICKS.map((tick) => (
            <span
              key={tick.level}
              className={'volume-tick'}
              style={{ bottom: `${(tick.level / MAX_VOLUME_LEVEL) * 100}%` }}
            >
              {tick.label}
            </span>
          ))}
        </div>
        <div className={'volume-slider-wrap'}>
          <input
            id={'volume-slider'}
            className={'volume-slider'}
            type={'range'}
            min={0}
            max={MAX_VOLUME_LEVEL}
            step={1}
            value={volume}
            onChange={(event) => onChange(Number(event.target.value))}
            aria-valuetext={`Level ${volume} of ${MAX_VOLUME_LEVEL} (${zoneLabel(volume)})`}
          />
          <VolumeMeter getLevel={getLevel} />
        </div>
      </div>
      <Text size={'sm'} fw={700}>
        {zoneLabel(volume)}
      </Text>
    </Box>
  );
}

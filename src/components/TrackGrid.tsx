import { Box, Text, Title } from '@mantine/core';

import type { Track, TrackGroup } from '../lib/types';

import { TrackTile } from './TrackTile';

interface TrackGridProps {
  tracks: Track[];
  /**
   * Optional section structure from the playlist's `.metafile` groups.
   * Tracks that belong to no group are rendered last, without a header.
   */
  groups?: TrackGroup[] | undefined;
  activeId: string | null;
  loadingId: string | null;
  /** 0–1 progress of the active track. */
  progress: number;
  onSelect: (track: Track) => void;
  onQueue?: ((track: Track) => void) | undefined;
}

interface TrackSection {
  title?: string;
  tracks: Track[];
}

/**
 * Splits the flat track list into display sections: one per group (in the
 * order given), then the tracks that belong to no group.
 */
function toSections(tracks: Track[], groups: TrackGroup[] | undefined): TrackSection[] {
  if (groups === undefined || groups.length === 0) {
    return [{ tracks }];
  }
  const trackById = new Map(tracks.map((track) => [track.id, track]));
  const groupedIds = new Set<string>();
  const sections: TrackSection[] = [];
  for (const group of groups) {
    const groupTracks = group.trackIds
      .map((id) => trackById.get(id))
      .filter((track): track is Track => track !== undefined);
    if (groupTracks.length === 0) {
      continue;
    }
    for (const track of groupTracks) {
      groupedIds.add(track.id);
    }
    const section: TrackSection = { tracks: groupTracks };
    if (group.title !== undefined) {
      section.title = group.title;
    }
    sections.push(section);
  }
  const rest = tracks.filter((track) => !groupedIds.has(track.id));
  if (rest.length > 0) {
    sections.push({ tracks: rest });
  }
  return sections;
}

/**
 * Responsive grid of track tiles; columns are at least 250px wide. When the
 * playlist defines groups, the tracks are rendered as stacked sections with
 * a title header per group; ungrouped tracks come last.
 */
export function TrackGrid({
  tracks,
  groups,
  activeId,
  loadingId,
  progress,
  onSelect,
  onQueue
}: TrackGridProps) {
  if (tracks.length === 0) {
    return (
      <Text size={'sm'} c={'dimmed'}>
        This playlist is empty — add a YouTube or audio URL above.
      </Text>
    );
  }
  const sections = toSections(tracks, groups);
  return (
    <Box style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {sections.map((section, index) => (
        <Box key={`section-${index}`}>
          {section.title !== undefined && (
            <Title order={2} c={'dimmed'} style={{ textTransform: 'uppercase' }}>
              {section.title}
            </Title>
          )}
          <Box
            role={'list'}
            aria-label={section.title}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
              gap: '0.75rem'
            }}
          >
            {section.tracks.map((track) => (
              <Box key={track.id} role={'listitem'}>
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
        </Box>
      ))}
    </Box>
  );
}

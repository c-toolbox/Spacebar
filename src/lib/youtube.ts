import rawList from '../music/youtube.txt?raw';

import type { Chapter, YouTubeTrack } from './types';

export const YOUTUBE_PLAYLIST_NAME = 'YouTube';

/**
 * YouTube's standard thumbnail for a video (480×360, always available).
 */
export function youtubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const CHAPTER_LINE = /^\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{2})\s+(.{1,120})$/;

export interface ParsedYouTubeUrl {
  videoId: string;
  startSeconds?: number;
}

/**
 * Parses a start-time given as plain seconds (`90`), `m:ss` (`1:30`) or
 * `h:mm:ss` (`1:02:03`). Returns `null` when the value is not a time.
 */
export function parseTimeValue(value: string): number | null {
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const match = trimmed.match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})$/);
  if (match === null) {
    return null;
  }
  const hours = match[1] === undefined ? 0 : Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  if (minutes > 59 || seconds > 59) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Extracts the video id (and an optional start time from `?t=`/`?start=`)
 * from the common YouTube URL shapes: watch, youtu.be, shorts, embed, live.
 */
export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeUrl | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '');
  let videoId: string | null = null;
  if (host === 'youtu.be') {
    videoId = url.pathname.slice(1).split('/')[0] ?? null;
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com'
  ) {
    const pathParts = url.pathname.split('/').filter(Boolean);
    const [kind, candidate] = pathParts;
    if (kind === 'watch' && candidate === undefined) {
      videoId = url.searchParams.get('v');
    } else if (
      (kind === 'shorts' || kind === 'embed' || kind === 'live' || kind === 'v') &&
      candidate !== undefined
    ) {
      videoId = candidate;
    }
  }
  if (videoId === null || !VIDEO_ID_PATTERN.test(videoId)) {
    return null;
  }

  const result: ParsedYouTubeUrl = { videoId };
  const startParam = url.searchParams.get('t') ?? url.searchParams.get('start');
  if (startParam !== null) {
    const start = parseTimeValue(startParam);
    if (start !== null) {
      result.startSeconds = start;
    }
  }
  return result;
}

/**
 * Parses chapter markers out of a video description. YouTube only treats a
 * description as having chapters when it contains at least three markers, so
 * fewer than that yields an empty list.
 */
export function parseChapters(description: string): Chapter[] {
  const chapters: Chapter[] = [];
  for (const line of description.split(/\r?\n/)) {
    const match = line.match(CHAPTER_LINE);
    if (match === null) {
      continue;
    }
    const hours = match[1] === undefined ? 0 : Number(match[1]);
    const minutes = Number(match[2] ?? 0);
    const seconds = Number(match[3] ?? 0);
    const title = (match[4] ?? '').trim();
    if (minutes > 59 || seconds > 59 || title === '') {
      continue;
    }
    chapters.push({ time: hours * 3600 + minutes * 60 + seconds, title });
  }
  return chapters.length >= 3 ? chapters : [];
}

/**
 * Fetches a video's title via noembed's oEmbed endpoint, falling back to
 * YouTube's own oEmbed endpoint (useful when noembed is blocked), and to a
 * generic title when both fail (offline, …).
 */
export async function fetchYouTubeTitle(videoId: string): Promise<string> {
  const fallback = `YouTube ${videoId}`;
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const endpoints = [
    `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
    `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
  ];
  for (const url of endpoints) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        continue;
      }
      const data = (await response.json()) as { title?: string; error?: string };
      if (typeof data.title === 'string' && data.title !== '') {
        return data.title;
      }
    } catch {
      // Try the next endpoint.
    }
  }
  return fallback;
}

/**
 * Reads the YouTube playlist from `src/music/youtube.txt`: one URL per line,
 * blank lines and lines starting with `#` are ignored. Titles are resolved
 * at runtime (see `fetchYouTubeTitle`), so this only stores the video ids.
 */
export function loadYouTubeTracks(): YouTubeTrack[] {
  const tracks: YouTubeTrack[] = [];
  const seen = new Set<string>();
  for (const line of rawList.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const parsed = parseYouTubeUrl(trimmed);
    if (parsed === null || seen.has(parsed.videoId)) {
      continue;
    }
    seen.add(parsed.videoId);
    tracks.push({
      id: `youtube:${parsed.videoId}`,
      kind: 'youtube',
      videoId: parsed.videoId,
      artUrl: youtubeThumbnailUrl(parsed.videoId),
      startSeconds: parsed.startSeconds,
      title: `YouTube ${parsed.videoId}`,
      playlist: YOUTUBE_PLAYLIST_NAME,
      chapters: []
    });
  }
  return tracks;
}

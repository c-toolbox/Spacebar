/** Formats seconds as `m:ss` (or `h:mm:ss` for an hour or more). */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const secondsPart = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secondsPart}`;
  }
  return `${minutes}:${secondsPart}`;
}

/** `my_cool_track` -> `My Cool Track`, `01` -> `Track 01`. */
export function prettify(name: string): string {
  const spaced = name.replace(/[-_]+/g, ' ').trim();
  if (/^\d+$/.test(spaced)) {
    return `Track ${spaced}`;
  }
  return spaced
    .split(' ')
    .filter(Boolean)
    .map((word) =>
      word[0] !== undefined ? `${word[0].toUpperCase()}${word.slice(1)}` : word
    )
    .join(' ');
}

/**
 * Best-effort extraction of a title from a remote audio file, so temporary
 * tracks get a real name instead of the raw file name. Supports MP3 (ID3v2
 * TIT2), OGG Vorbis and FLAC (VORBIS_COMMENT). Returns null when the file
 * can't be fetched (e.g. no CORS) or has no readable title.
 */

const FETCH_TIMEOUT_MS = 10_000;

function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i);
  }
  return out;
}

function findBytes(haystack: Uint8Array, needle: Uint8Array): number {
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      return i;
    }
  }
  return -1;
}

function decodeUtf8(data: Uint8Array): string {
  return new TextDecoder('utf-8').decode(data);
}

/** Reads a list of `KEY=value` comments (Vorbis comment format). */
function readComments(bytes: Uint8Array, offset: number): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  let pos = offset;
  while (pos + 4 <= bytes.length) {
    const len = view.getUint32(pos, false);
    pos += 4;
    if (len === 0) {
      break;
    }
    if (pos + len > bytes.length) {
      break;
    }
    const text = decodeUtf8(bytes.subarray(pos, pos + len));
    pos += len;
    const eq = text.indexOf('=');
    if (eq > 0) {
      out.set(text.slice(0, eq), text.slice(eq + 1));
    }
  }
  return out;
}

function titleFromOgg(bytes: Uint8Array): string | null {
  const idx = findBytes(bytes, ascii('VORBIS_COMMENT'));
  if (idx === -1) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const listLen = view.getUint32(idx + 14, false);
  const start = idx + 18;
  if (start + listLen > bytes.length) {
    return null;
  }
  return readComments(bytes, start).get('TITLE') ?? null;
}

function titleFromFlac(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 4;
  while (pos + 4 <= bytes.length) {
    const header = bytes[pos] ?? 0;
    const isLast = (header & 0x80) !== 0;
    const type = header & 0x0f;
    const len =
      ((bytes[pos + 1] ?? 0) << 16) |
      ((bytes[pos + 2] ?? 0) << 8) |
      (bytes[pos + 3] ?? 0);
    const dataStart = pos + 4;
    if (type === 4) {
      // VORBIS_COMMENT: vendor length, vendor, comment count, comments.
      const vendorLen = view.getUint32(dataStart, false);
      const commentsStart = dataStart + 4 + vendorLen + 4;
      return readComments(bytes, commentsStart).get('TITLE') ?? null;
    }
    pos = dataStart + len;
    if (isLast) {
      break;
    }
  }
  return null;
}

function syncSafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) & 0x7f) * 0x800000 +
    ((bytes[offset + 1] ?? 0) & 0x7f) * 0x10000 +
    ((bytes[offset + 2] ?? 0) & 0x7f) * 0x100 +
    ((bytes[offset + 3] ?? 0) & 0x7f)
  );
}

function decodeByEncoding(encoding: number, data: Uint8Array): string {
  switch (encoding) {
    case 1:
      return new TextDecoder('utf-16').decode(data);
    case 2:
      return new TextDecoder('utf-16be').decode(data);
    case 3:
      return decodeUtf8(data);
    default:
      return new TextDecoder('iso-8859-1').decode(data);
  }
}

function titleFromId3(bytes: Uint8Array): string | null {
  if (bytes.length < 10) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = bytes[3] ?? 0;
  const size = syncSafe(bytes, 6);
  const end = Math.min(10 + size, bytes.length);
  let pos = 10;
  while (pos + 10 <= end) {
    const id = String.fromCharCode(
      bytes[pos] ?? 0,
      bytes[pos + 1] ?? 0,
      bytes[pos + 2] ?? 0,
      bytes[pos + 3] ?? 0
    );
    if (!/^[A-Z0-9]{4}$/.test(id)) {
      break;
    }
    const frameSize =
      version >= 4 ? syncSafe(bytes, pos + 4) : view.getUint32(pos + 4, false);
    const dataStart = pos + 10;
    if (id === 'TIT2') {
      const data = bytes.subarray(dataStart, Math.min(dataStart + frameSize, end));
      if (data.length < 2) {
        return null;
      }
      const text = decodeByEncoding(data[0] ?? 0, data.subarray(1))
        .replace(/\0+$/g, '')
        .trim();
      return text !== '' ? text : null;
    }
    if (frameSize === 0) {
      break;
    }
    pos = dataStart + frameSize;
  }
  return null;
}

/** Fetches the audio file and returns its embedded title, if any. */
export async function fetchAudioTitle(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, mode: 'cors' });
    if (!response.ok) {
      return null;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 4) {
      return null;
    }
    const head = String.fromCharCode(
      bytes[0] ?? 0,
      bytes[1] ?? 0,
      bytes[2] ?? 0,
      bytes[3] ?? 0
    );
    if (head === 'OggS') {
      return titleFromOgg(bytes);
    }
    if (head === 'fLaC') {
      return titleFromFlac(bytes);
    }
    if (head === 'ID3') {
      return titleFromId3(bytes);
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

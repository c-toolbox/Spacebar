# Sound control for OpenSpace

A dark, full-viewport sound control for the OpenSpace game, rebuilt with
React, TypeScript and [Mantine](https://mantine.dev). It plays local music
files, YouTube videos and direct audio URLs, with a 1.5 s crossfade between
tracks — recreating the behaviour of the original site.

## Features

- **Local playlists** — every folder under `src/music/` becomes a playlist;
  audio files inside it become tracks (artwork is matched by file name).
- **YouTube playlist** — videos listed in `src/music/youtube.txt`, played
  through the YouTube IFrame API (loaded lazily on first play).
- **Temporary tracks** — paste a YouTube URL or a direct audio file URL into
  the input at the top of the page to add and play it immediately.
- **Crossfading player** — the incoming track fades in while the outgoing one
  fades out (1.5 s), across both playback engines.
- **Volume control** — vertical 0–10 slider with the original site's
  N / L / M / H color zones; the level is squared for a perceptually even
  scale.
- **Now playing bar** — track title, seek slider with elapsed/total time and
  a stop button. Tracks loop, like the original site.
- **Mantine dark theme** — the app is dark-only; components (Select, Button,
  TextInput, Badge, …) come from Mantine, and the page skeleton uses a CSS
  grid layout per the [Chrome Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance).

## Getting started

```sh
npm install
npm run dev       # start the dev server
npm run build     # type-check + production build
npm run preview   # serve the production build
npm run lint      # ESLint (with --fix)
```

## Adding local music

1. Create a folder in `src/music/` — the folder name is the playlist name
   (e.g. `src/music/my_album/`).
2. Drop audio files in it: `mp3`, `ogg`, `flac`, `wav`, `m4a` or `webm`.
3. Optionally add artwork: an image (`png`, `jpg`, `webp`, `avif`, `gif`)
   with the same base name as an audio file (e.g. `01.mp3` + `01.png`).

File names are prettified for display: dashes/underscores become spaces and
each word is capitalized (`my_cool_track` → `My Cool Track`; a bare number
becomes `Track 01`). Tracks are sorted naturally, so `2` comes before `10`.

Everything is resolved at build time with Vite's `import.meta.glob`, so no
code changes are needed.

## Adding YouTube tracks

Add one URL per line to `src/music/youtube.txt`:

```
# comment lines and blank lines are ignored
https://www.youtube.com/watch?v=dQw4w9WgXcQ
https://youtu.be/dQw4w9WgXcQ?t=42
```

Supported shapes: `watch?v=`, `youtu.be/`, `shorts/`, `embed/` and `live/`,
including `?t=` / `?start=` start times (plain seconds, `m:ss` or `h:mm:ss`).
Titles are fetched at runtime via noembed's oEmbed endpoint and fall back to
`YouTube <id>` when offline.

## Temporary tracks

The input at the top of the page accepts:

- a YouTube URL (any supported shape) — added to a **YouTube** playlist, or
- a direct audio file URL (e.g. `https://example.com/song.mp3`) — added to a
  **Temporary** playlist.

Temporary tracks live only for the current page session.

## Architecture

```
src/
├── App.tsx                  # layout, playlist selection, add-track form
├── theme.ts                 # Mantine theme (dark, blue primary)
├── index.css                # page skeleton (CSS grid) + custom control styles
├── components/
│   ├── TrackTile.tsx        # square track button with progress + loading
│   ├── TrackGrid.tsx        # responsive grid of tiles
│   ├── VolumeControl.tsx    # vertical 0–10 slider (native range input)
│   └── NowPlaying.tsx       # title, seek slider, stop button
├── lib/
│   ├── types.ts             # Track / Playlist types
│   ├── music.ts             # discovers local playlists from src/music/
│   ├── youtube.ts           # URL parsing, chapter parsing, list loading
│   └── format.ts            # time + name formatting
├── player/
│   ├── audioEngine.ts       # HTMLAudioElement engine (crossfade, loop)
│   ├── youtubeEngine.ts     # YouTube IFrame API engine (lazy load)
│   └── usePlayer.ts         # hooks that create/dispose the engines
└── music/
    ├── openspace/           # the OpenSpace soundtrack (22 tracks + art)
    └── youtube.txt          # YouTube playlist
```

Both engines are framework-agnostic classes created inside React effects
(the standard "external store" pattern) and report into a single
`PlayerState`. Each engine registers the other as its *crossfade target*, so
starting a track in one engine fades the other one out.

Design notes (per the Chrome Modern Web Guidance):

- the page skeleton is a CSS grid (`grid-template-areas`) with a
  full-height scroll container for the track list;
- sliders are native `<input type="range">` / `<progress>` elements, styled
  with vendor pseudo-elements and driven by live values;
- `color-scheme: dark` is set before first paint so native UI (scrollbars,
  form controls) matches the theme;
- animations respect `prefers-reduced-motion`.

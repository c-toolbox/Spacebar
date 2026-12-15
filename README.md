# Sound control for OpenSpace

A dark, full-viewport sound control for the OpenSpace game, rebuilt with
React, TypeScript and [Mantine](https://mantine.dev). It plays local music
files, YouTube videos and direct audio URLs, with crossfading between tracks
— recreating the behaviour of the original site.

## Features

- **Local playlists** — every folder under `src/music/` becomes a playlist;
  audio files inside it become tracks (artwork is matched by file name).
- **`.metafile` structure** — a playlist folder may contain a JSON
  `.metafile` that sets the display name, track order, per-track titles and
  **sub-chapters** (see below).
- **YouTube playlist** — videos listed in `src/music/youtube.txt`, played
  through the YouTube IFrame API (loaded lazily on first play). YouTube
  tracks show the video's thumbnail as artwork (tiles, queue and player bar).
- **Temporary tracks** — paste a YouTube URL or a direct audio file URL into
  the input in the header to add it to the **currently selected playlist**
  (unsaved, in memory only) and play it immediately. Direct audio URLs get
  their real name from the file's embedded metadata (ID3v2 / OGG / FLAC)
  when available, otherwise the file name is used. The same URL/video can't
  be added to the same playlist twice.
- **Temporary playlists** — the `+` button next to the tabs creates a new
  (unsaved) playlist; the pencil icon on its tab renames it.
- **Queue** — use the `+` button on a tile to add tracks to the queue, then
  reorder, remove or jump to entries in the always-visible "Up next" panel.
  Playing a track does not fill the queue automatically.
- **Transport controls** — Spotify-style bottom bar with previous,
  play/pause (faded), next, stop and a **loop toggle**, plus a full-width
  seek slider with chapter markers.
- **Looping** — tracks loop by default; the loop button in the player bar
  (highlighted when on) toggles it, so the player advances through the
  queue instead.
- **Crossfading player** — the incoming track fades in while the outgoing one
  fades out, across both playback engines. Crossfade, fade-in and fade-out
  durations are configurable in the settings (persisted to localStorage).
- **Peak normalizer** — optional Web Audio gain that keeps local audio at a
  steady perceived loudness (local tracks only; YouTube audio can't be
  tapped).
- **Volume control** — vertical 0–10 slider with the original site's
  N / L / M / H color zones, a dB reference scale, and a single-bar live
  output meter on a −60…0 dB scale (green → yellow → red; a gentle pulse
  for YouTube where metering is impossible).
- **Password gate** — set `VITE_PASSWORD` in `.env` to require a password
  before the player opens (empty value disables the gate).
- **Mantine dark theme** — the app is dark-only; components (Tabs, Button,
  TextInput, Modal, Switch, …) come from Mantine, and the page skeleton uses
  a CSS grid layout per the [Chrome Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance).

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

### Playlist structure: the `.metafile`

A playlist folder may contain a `.metafile` (JSON) that determines the
structure. All fields are optional:

```json
{
  "name": "My Album",
  "order": ["02.mp3", "01.mp3"],
  "tracks": [
    {
      "file": "01.mp3",
      "title": "Opening",
      "chapters": [
        { "time": 0, "title": "Intro" },
        { "time": 120, "title": "Main theme" }
      ]
    }
  ]
}
```

- `name` — display name of the playlist (folder name is prettified when
  omitted).
- `order` — explicit track order by file name; unlisted files follow in
  natural order.
- `tracks` — per-file overrides: `title` and `chapters` (sub-chapters).

Sub-chapters appear as clickable markers on the seek slider, and the current
chapter is shown next to the track title in the player bar. See
`src/music/openspace/.metafile.example` for a reference.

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

The input in the header accepts:

- a YouTube URL (any supported shape), or
- a direct audio file URL (e.g. `https://example.com/song.mp3`).

Both are added to the **currently selected playlist** (built-in or
temporary) and played immediately. The addition is in-memory only — the
music folder and `.metafile` are never modified.

The app fetches the audio file and reads the embedded title (ID3v2 `TIT2`
for MP3, `VORBIS_COMMENT` for OGG/FLAC) when the server allows CORS;
otherwise the file name is used. Adding the same URL or video to the same
playlist again is rejected. Temporary tracks and playlists live only for
the current page session.

## Player settings

The gear icon in the header opens the settings (stored in localStorage):

- **Crossfade between tracks** — overlap duration when switching tracks.
- **Fade in** — duration when a track starts from silence.
- **Fade out (stop)** — duration when playback is stopped.
- **Peak normalizer** — levels local audio via Web Audio (see note above).

Looping is toggled directly in the player bar (repeat button, highlighted
when on).

## Password gate

Set `VITE_PASSWORD` in `.env` (plain text) to protect the page:

```
VITE_PASSWORD=openspace
```

An empty or missing value disables the gate. The unlock is kept in
sessionStorage for the browser session. Note that this is a client-side
gate — it stops casual access, not a determined one.

## Architecture

```
src/
├── App.tsx                  # layout, tabs, queue, add-track form, gate
├── theme.ts                 # Mantine theme (dark, blue primary)
├── icons.ts                 # central icon registry (react-icons re-exports)
├── index.css                # page skeleton (CSS grid) + custom control styles
├── components/
│   ├── TrackTile.tsx        # square track button with title, progress + queue button
│   ├── TrackGrid.tsx        # responsive grid of tiles (min 250px)
│   ├── VolumeControl.tsx    # vertical 0–10 slider with dB scale + output meter
│   ├── VolumeMeter.tsx      # single-bar live output meter (−60…0 dB, rAF-driven)
│   ├── PlayerBar.tsx        # bottom bar: transport (incl. loop) + seek + chapters
│   ├── QueuePanel.tsx       # always-visible "Up next" list (jump / reorder / remove)
│   ├── SettingsModal.tsx    # fades, normalizer
│   └── PasswordGate.tsx     # VITE_PASSWORD gate
├── lib/
│   ├── types.ts             # Track / Playlist / Chapter types
│   ├── music.ts             # playlist store: local + .metafile + YouTube + temp
│   ├── settings.ts          # player settings (localStorage)
│   ├── audioMeta.ts         # embedded title extraction (ID3v2/OGG/FLAC)
│   ├── youtube.ts           # URL parsing, chapter parsing, list loading
│   └── format.ts            # time + name formatting
├── player/
│   ├── audioEngine.ts       # HTMLAudioElement engine (fades, Web Audio meter)
│   ├── youtubeEngine.ts     # YouTube IFrame API engine (lazy load)
│   └── usePlayer.ts         # hooks that create/dispose the engines
└── music/
    ├── openspace/           # the OpenSpace soundtrack (22 tracks + art)
    ├── openspace/.metafile  # playlist structure (name / order / chapters)
    └── youtube.txt          # YouTube playlist
```

Both engines are framework-agnostic classes created inside React effects
(the standard "external store" pattern) and report into a single
`PlayerState`. Each engine registers the other as its *crossfade target*, so
starting a track in one engine fades the other one out. Track end is
reported back to the app, which decides between looping (setting) and
advancing the queue.

The audio engine routes local audio through a Web Audio graph
(element → gain → analyser → destination): the analyser feeds the VU meter
and the gain node applies the optional peak normalizer. Cross-origin files
without CORS simply skip the graph.

Design notes (per the Chrome Modern Web Guidance):

- the page skeleton is a CSS grid (`grid-template-areas`) with a
  full-height scroll container for the track list;
- sliders are native `<input type="range">` / `<progress>` elements, styled
  with vendor pseudo-elements and driven by live values;
- `color-scheme: dark` is set before first paint so native UI (scrollbars,
  form controls) matches the theme;
- animations respect `prefers-reduced-motion`.

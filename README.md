# Sound control for OpenSpace

A dark, full-viewport sound control for the OpenSpace game, rebuilt with
React, TypeScript and [Mantine](https://mantine.dev). It plays local music
files, YouTube videos and direct audio URLs, with crossfading between tracks
— recreating the behaviour of the original site.

## Features

- **Local playlists** — every folder under `src/music/` becomes a playlist;
  audio files inside it become tracks (artwork is matched by file name).
- **`.metafile` structure** — a playlist folder may contain a JSON
  `.metafile` that sets the display name, **track groups** ("sub-playlists"),
  track order, per-track titles and **sub-chapters** (see below).
- **YouTube playlist** — videos listed in `src/music/youtube.txt`, played
  through the YouTube IFrame API (loaded lazily on first play). YouTube
  tracks show the video's thumbnail as artwork (tiles, queue and player bar).
- **Adding tracks** — paste a YouTube URL or a direct audio file URL into
  the input in the header to add it to the **currently selected playlist**
  and play it immediately. Direct audio URLs get their real name from the
  file's embedded metadata (ID3v2 / OGG / FLAC) when available, otherwise
  the file name is used. The same URL/video can't be added to the same
  playlist twice. Tracks added to a **custom** playlist are saved on the
  server; additions to built-in playlists are in-memory only.
- **Custom playlists** — the `+` button next to the tabs (admin password
  only) creates a playlist **on the server**; the pencil icon on its tab
  renames it and the trash icon deletes it (two-step confirm). The playlist
  list scrolls horizontally when the window is too narrow.
- **Queue** — use the `+` button on a tile (or **shift-click** anywhere on
  the tile) to add tracks to the queue, then reorder, remove or jump to
  entries in the always-visible "Up next" panel. Playing a track does not
  fill the queue automatically.
- **Transport controls** — Spotify-style bottom bar with previous,
  play/pause (faded), next, stop and a **loop toggle**, plus a full-width
  seek slider with chapter markers.
- **Looping** — tracks loop by default; the loop button in the player bar
  (highlighted when on) toggles it, so the player advances through the
  queue instead.
- **Crossfading player** — the incoming track fades in while the outgoing one
  fades out, across both playback engines. Crossfade, fade-in and fade-out
  durations are configurable in the settings (persisted as a JSON file on
  the backend; overridable per session via URL parameters).
- **Peak normalizer** — optional Web Audio gain that keeps local audio at a
  steady perceived loudness (local tracks only; YouTube audio can't be
  tapped).
- **Volume control** — vertical 0–10 slider with the original site's
  N / L / M / H color zones and a dB reference scale. The live output meter
  is overlaid on the track as a darkened fill that snaps up with the signal
  and fades down slowly; it is hidden entirely when metering is unavailable
  (YouTube, cross-origin audio without Web Audio).
- **Password gate** — set `VITE_PASSWORD` / `VITE_ADMIN_PASSWORD` in `.env`
  to protect the page with a two-tier password (see below).
- **Mantine dark theme** — the app is dark-only; components (Tabs, Button,
  TextInput, Modal, Switch, …) come from Mantine, and the page skeleton uses
  a CSS grid layout per the [Chrome Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance).

## Getting started

```sh
npm install
npm run dev       # dev server (includes the settings/playlist API)
npm run build     # type-check + production build (app + server)
npm start         # production server: serves dist/ + the API on :4173
npm run preview   # serve the production build (static, no API)
npm run lint      # ESLint (with --fix)
```

In development the Vite dev server mounts the API under `/api` (same code as
the production server). In production, `npm start` serves the built app and
the API on one port (`PORT` env, default 4173).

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
  "groups": [
    { "title": "Opening act", "tracks": ["02.mp3", "01.mp3"] },
    { "tracks": ["03.mp3"] }
  ],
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
- `groups` — sections ("sub-playlists") of tracks, rendered top to bottom in
  the order listed, each with an optional `title` header. Tracks inside a
  group appear in the listed order and are placed there regardless of
  `order`; a track listed in several groups belongs to the first one. Tracks
  that are not part of any group follow after all groups, in the regular
  order.
- `order` — explicit track order by file name for the tracks that are not in
  any group; unlisted files follow in natural order.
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

## Adding tracks (YouTube / audio URLs)

The input in the header accepts:

- a YouTube URL (any supported shape), or
- a direct audio file URL (e.g. `https://example.com/song.mp3`).

Both are added to the **currently selected playlist** (built-in or custom)
and played immediately. The addition to a **custom** playlist is persisted
on the server (survives reloads); additions to built-in playlists are
in-memory only — the music folder and `.metafile` are never modified.

The app fetches the audio file and reads the embedded title (ID3v2 `TIT2`
for MP3, `VORBIS_COMMENT` for OGG/FLAC) when the server allows CORS;
otherwise the file name is used. Adding the same URL or video to the same
playlist again is rejected.

## Player settings

The gear icon in the header opens the settings (persisted as
`data/settings.json` on the backend, shared by everyone using that server):

- **Crossfade between tracks** — overlap duration when switching tracks.
- **Fade in** — duration when a track starts from silence.
- **Fade out (stop)** — duration when playback is stopped.
- **Peak normalizer** — levels local audio via Web Audio (see note above).

Looping is toggled directly in the player bar (repeat button, highlighted
when on).

## URL parameters (venue setups)

The URL can pre-load a playlist and specific settings, so each venue (dome,
VR arena, …) gets its own setup via a bookmark:

```
https://your-server/?playlist=Techno&crossfade=2&fadeIn=1&fadeOut=1&loop=off&normalize=on
```

| Parameter    | Meaning                                                        |
| ------------ | -------------------------------------------------------------- |
| `playlist`   | Select the playlist by id (e.g. `local:openspace`) or name     |
| `crossfade`  | Crossfade duration in seconds (0–30)                           |
| `fadeIn`     | Fade-in duration in seconds (0–30)                             |
| `fadeOut`    | Fade-out duration in seconds (0–30)                            |
| `loop`       | `on` / `off`                                                   |
| `normalize`  | `on` / `off`                                                   |

The settings parameters override the values stored on the server for the
current session; changes made in the settings dialog are saved back to the
server.

## Passwords

Set the passwords in `.env` (plain text):

```
VITE_PASSWORD=openspace
VITE_ADMIN_PASSWORD=
PASSWORD=openspace
ADMIN_PASSWORD=
```

- **Normal password** (`VITE_PASSWORD` + `PASSWORD`) — unlocks playback,
  queue, settings and adding YouTube/audio URLs.
- **Admin password** (`VITE_ADMIN_PASSWORD` + `ADMIN_PASSWORD`) — everything
  above plus creating, renaming and deleting playlists.

Each pair must match: the `VITE_` value is what the browser checks at the
gate (it is bundled into the app, so it stops casual access, not a
determined one), while the server-side value is what the API validates on
every mutating request. Leave both values of a tier empty to disable it;
with no passwords at all the gate is skipped entirely (full access). The
unlock (role + password) is kept in sessionStorage for the browser session.

## Backend

The settings and custom playlists live as JSON files next to the server
(git-ignored, created on first write):

```
data/
├── settings.json    # player settings
└── playlists.json   # custom playlists + their tracks
```

The API (same handler in dev and production) is minimal:

| Endpoint                          | Auth        | Purpose                    |
| --------------------------------- | ----------- | -------------------------- |
| `GET /api/settings`               | —           | read settings              |
| `PUT /api/settings`               | any role    | save settings              |
| `GET /api/playlists`              | —           | list custom playlists      |
| `POST /api/playlists`             | admin       | create a playlist          |
| `PUT /api/playlists/:id`          | admin       | rename a playlist          |
| `DELETE /api/playlists/:id`       | admin       | delete a playlist          |
| `POST /api/playlists/:id/tracks`  | any role    | add a track                |
| `DELETE /api/playlists/:id/tracks/:trackId` | any role | remove a track    |

Mutating requests send the unlocked password as `Authorization: Bearer
<pw>`; the server maps it to a role (`ADMIN_PASSWORD` → admin, `PASSWORD` →
user) and rejects anything else. The production server (`server/index.ts`)
is dependency-free Node: it serves `dist/` with SPA fallback and the API on
one port. If the API is unreachable (e.g. static hosting via
`npm run preview`), the app still works — settings and custom playlists
just don't persist.

## Architecture

```
server/
├── api.ts                     # JSON-file API (settings + playlists, auth)
└── index.ts                   # production server: dist/ + /api on one port
src/
├── App.tsx                  # layout, tabs, queue, add-track form, gate
├── theme.ts                 # Mantine theme (dark, blue primary)
├── icons.ts                 # central icon registry (react-icons re-exports)
├── index.css                # page skeleton (CSS grid) + custom control styles
├── components/
│   ├── TrackTile.tsx        # square track button with title, progress + queue button
│   ├── TrackGrid.tsx        # responsive grid of tiles (min 250px)
│   ├── VolumeControl.tsx    # vertical 0–10 slider with dB scale + meter overlay
│   ├── VolumeMeter.tsx      # live output meter (dark overlay, rAF-driven)
│   ├── PlayerBar.tsx        # bottom bar: transport (incl. loop) + seek + chapters
│   ├── QueuePanel.tsx       # always-visible "Up next" list (jump / reorder / remove)
│   ├── SettingsModal.tsx    # fades, normalizer
│   └── PasswordGate.tsx     # two-tier password gate (user / admin)
├── lib/
│   ├── types.ts             # Track / Playlist / Chapter types
│   ├── music.ts             # playlist store: local + .metafile + YouTube + custom
│   ├── api.ts               # backend API client + stored role/credential
│   ├── settings.ts          # player settings (server JSON + URL overrides)
│   ├── audioMeta.ts         # embedded title extraction (ID3v2/OGG/FLAC)
│   ├── youtube.ts           # URL parsing, chapter parsing, list loading
│   └── format.ts            # time + name formatting
├── player/
│   ├── audioEngine.ts       # HTMLAudioElement engine (fades, Web Audio meter)
│   ├── youtubeEngine.ts     # YouTube IFrame API engine (lazy load)
│   └── usePlayer.ts         # hooks that create/dispose the engines
└── music/
    ├── openspace/           # the OpenSpace soundtrack (22 tracks + art)
    ├── openspace/.metafile  # playlist structure (name / groups / order / chapters)
    └── youtube.txt          # YouTube playlist
data/                        # created at runtime, git-ignored
├── settings.json            # player settings
└── playlists.json           # custom playlists + their tracks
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

# Spacebar

A full-viewport music player for playing local
music files, YouTube videos and direct audio URLs, with crossfading between
tracks. Built with React, TypeScript and [Mantine](https://mantine.dev).

## Features

- **Local playlists** — every folder under `src/music/` is a playlist; audio
  files inside it are tracks (artwork is matched by file name).
- **`.metafile`** — optional JSON per playlist folder: display name, track
  groups, track order, per-track titles and sub-chapters, and YouTube tracks.
- **YouTube playlist** — videos listed in `src/music/youtube.txt`, played
  through the YouTube IFrame API; the video thumbnail is used as artwork.
- **Add tracks at runtime** — paste a YouTube URL or a direct audio URL into
  the header input to add it to the selected playlist and play it. Direct
  audio URLs get their real name from embedded metadata (ID3v2/OGG/FLAC) when
  CORS allows. Additions to custom playlists are persisted on the server;
  additions to built-in playlists are in-memory only.
- **Custom playlists** — create, rename and delete playlists (admin password);
  persisted on the server.
- **Queue** — "Up next" panel with jump, reorder and remove.
- **Transport** — previous, play/pause, next, stop, loop toggle and a seek
  slider with chapter markers.
- **Crossfading** — the incoming track fades in while the outgoing one fades
  out; all fade durations are configurable.
- **Peak normalizer** — optional Web Audio gain that keeps local audio at a
  steady perceived loudness.
- **Volume control** — 0–10 slider with a dB scale and a live output meter.
- **Password gate** — optional two-tier password (user / admin).

## Getting started

```sh
npm install
cp .env.example .env   # optional: passwords and port
npm run dev            # dev server (app + API) at http://localhost:5173
```

### Scripts

| Command            | Description                                                                      |
| ------------------ | -------------------------------------------------------------------------------- |
| `npm run dev`      | Vite dev server with the API mounted at `/api`                                   |
| `npm run build`    | Type-check, build the app (`dist/`) and the server (`dist-server/`)              |
| `npm start`        | Production server: serves `dist/` + the API on one port (`PORT`, default `4173`) |
| `npm run preview`  | Serve the production build statically (no API)                                   |
| `npm run lint`     | Prettier check + ESLint                                                          |
| `npm run lint-fix` | Prettier + ESLint with fixes                                                     |

In development the API is served by the Vite dev server; in production
`npm start` serves the built app and the API on one port.

## Configuration

### Environment (`.env`)

Copy `.env.example` to `.env`. Real environment variables take precedence over
the file.

| Variable              | Used by | Purpose                                                             |
| --------------------- | ------- | ------------------------------------------------------------------- |
| `VITE_PASSWORD`       | client  | Normal password: playback, queue, settings, adding tracks           |
| `VITE_ADMIN_PASSWORD` | client  | Admin password: adds playlist create/rename/delete                  |
| `PASSWORD`            | server  | Must match `VITE_PASSWORD`; validated on every mutating request     |
| `ADMIN_PASSWORD`      | server  | Must match `VITE_ADMIN_PASSWORD`                                    |
| `PORT`                | server  | Production server port (default `4173`)                             |
| `DATA_DIR`            | server  | Directory for `settings.json` / `playlists.json` (default `./data`) |

Each tier must match between client and server: the `VITE_` value is what the
browser checks at the gate (it is bundled into the app, so it stops casual
access, not a determined one), while the server-side value is what the API
validates on every mutating request. Leave a tier empty to disable it; with no
passwords at all the gate is skipped entirely.

### Local music (`src/music/`)

1. Create a folder — the folder name is the playlist name
   (e.g. `src/music/my_album/`).
2. Drop audio files in it: `mp3`, `ogg`, `flac`, `wav`, `m4a` or `webm`.
3. Optionally add artwork: an image (`png`, `jpg`, `webp`, `avif`, `gif`) with
   the same base name as an audio file (e.g. `01.mp3` + `01.png`).

File names are prettified for display (`my_cool_track` → `My Cool Track`; a
bare number becomes `Track 01`) and sorted naturally (`2` before `10`).
Everything is resolved at build time with Vite's `import.meta.glob`, so no
code changes are needed.

#### Playlist structure: the `.metafile`

A playlist folder may contain a `.metafile` (JSON) that determines the
structure. All fields are optional:

```json
{
  "name": "My Album",
  "youtube": [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    { "url": "https://youtu.be/jNQXAC9IVRw", "title": "Live session", "startSeconds": 90 }
  ],
  "groups": [
    { "title": "Opening act", "tracks": ["02.mp3", "01.mp3"] },
    { "tracks": ["03.mp3", "https://youtu.be/jNQXAC9IVRw"] }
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

- `name` — display name of the playlist (the folder name is prettified when
  omitted).
- `youtube` — YouTube tracks of the playlist: a URL string, or an object with
  `url` plus optional `title` and `startSeconds`. The same URL shapes as the
  header input are supported (`watch?v=`, `youtu.be/`, `shorts/`, `embed/`,
  `live/`, `?t=` start times). Without a `title`, the video title is fetched
  at runtime (falls back to `YouTube <id>` when offline). A folder with a
  `.metafile` but no audio files becomes a playlist of its YouTube tracks.
- `groups` — sections ("sub-playlists") rendered top to bottom in the order
  listed, each with an optional `title` header. `tracks` lists file names and
  YouTube URLs; tracks inside a group appear in the listed order, and a track
  listed in several groups belongs to the first one. Tracks not in any group
  follow after all groups.
- `order` — explicit track order by file name or YouTube URL for the tracks
  not in any group; unlisted files follow in natural order, then unlisted
  YouTube tracks in the order declared in `youtube`.
- `tracks` — per-file overrides: `title` and `chapters` (sub-chapters).

Sub-chapters appear as clickable markers on the seek slider, and the current
chapter is shown next to the track title in the player bar. See
`src/music/openspace/.metafile.example` for a reference.

### YouTube playlist (`src/music/youtube.txt`)

One URL per line; comments and blank lines are ignored:

```
https://www.youtube.com/watch?v=dQw4w9WgXcQ
https://youtu.be/dQw4w9WgXcQ?t=42
```

Supported shapes: `watch?v=`, `youtu.be/`, `shorts/`, `embed/` and `live/`,
including `?t=` / `?start=` start times (seconds, `m:ss` or `h:mm:ss`). Titles
are fetched at runtime via noembed's oEmbed endpoint (falling back to
YouTube's own oEmbed endpoint) and to `YouTube <id>` when offline.

### Player settings

The gear icon in the header opens the settings dialog. Values are persisted as
`data/settings.json` on the server (shared by everyone using that server):

- **Crossfade between tracks** — overlap duration when switching tracks (0–30 s).
- **Fade in** — duration when a track starts from silence (0–30 s).
- **Fade out (stop)** — duration when playback is stopped (0–30 s).
- **Peak normalizer** — levels local audio via Web Audio (on/off).

Looping is toggled directly in the player bar (repeat button, highlighted when
on).

### URL parameters

The URL can pre-load a playlist and settings, so each venue gets its own setup
via a bookmark:

```
https://your-server/?playlist=Techno&crossfade=2&fadeIn=1&fadeOut=1&loop=off&normalize=on
```

| Parameter   | Meaning                                                    |
| ----------- | ---------------------------------------------------------- |
| `playlist`  | Select the playlist by id (e.g. `local:openspace`) or name |
| `crossfade` | Crossfade duration in seconds (0–30)                       |
| `fadeIn`    | Fade-in duration in seconds (0–30)                         |
| `fadeOut`   | Fade-out duration in seconds (0–30)                        |
| `loop`      | `on` / `off`                                               |
| `normalize` | `on` / `off`                                               |

The parameters override the values stored on the server for the current
session; changes made in the settings dialog are saved back to the server.

## Backend

Settings and custom playlists live as JSON files (created on first write,
git-ignored; location overridable via `DATA_DIR`):

```
data/
├── settings.json    # player settings
└── playlists.json   # custom playlists + their tracks
```

| Endpoint                                    | Auth     | Purpose               |
| ------------------------------------------- | -------- | --------------------- |
| `GET /api/settings`                         | —        | read settings         |
| `PUT /api/settings`                         | any role | save settings         |
| `GET /api/playlists`                        | —        | list custom playlists |
| `POST /api/playlists`                       | admin    | create a playlist     |
| `PUT /api/playlists/:id`                    | admin    | rename a playlist     |
| `DELETE /api/playlists/:id`                 | admin    | delete a playlist     |
| `POST /api/playlists/:id/tracks`            | any role | add a track           |
| `DELETE /api/playlists/:id/tracks/:trackId` | any role | remove a track        |

Mutating requests send the unlocked password as `Authorization: Bearer <pw>`;
the server maps it to a role (`ADMIN_PASSWORD` → admin, `PASSWORD` → user) and
rejects anything else. If the API is unreachable (e.g. static hosting via
`npm run preview`), the app still works — settings and custom playlists just
don't persist.

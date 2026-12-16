/** A single chapter marker inside a YouTube video description. */
export interface Chapter {
  /** Start offset in seconds. */
  time: number;
  title: string;
}

interface TrackBase {
  id: string;
  title: string;
  playlist: string;
  /** Artwork (local image or YouTube thumbnail), when available. */
  artUrl?: string;
}

/** An audio file discovered under `src/music/<playlist>/`. */
export interface LocalTrack extends TrackBase {
  kind: 'local';
  url: string;
  /** Sub-chapters from the playlist's `.metafile`, if any. */
  chapters?: Chapter[];
}

/** A YouTube video, either from `src/music/youtube.txt` or added at runtime. */
export interface YouTubeTrack extends TrackBase {
  kind: 'youtube';
  videoId: string;
  startSeconds?: number | undefined;
  chapters: Chapter[];
}

/** A direct audio file URL added at runtime (temporary). */
export interface AudioUrlTrack extends TrackBase {
  kind: 'audio-url';
  url: string;
}

export type Track = LocalTrack | YouTubeTrack | AudioUrlTrack;

/** A named section of tracks inside a playlist (a `.metafile` group). */
export interface TrackGroup {
  /** Display title of the group; unnamed groups render without a header. */
  title?: string;
  /** Track ids that belong to this group, in display order. */
  trackIds: string[];
}

export interface Playlist {
  id: string;
  name: string;
  /** Built-in playlists come from the music folder; temporary ones are created at runtime. */
  builtIn: boolean;
  tracks: Track[];
  /**
   * Optional section structure from the `.metafile` `groups` field. Only
   * tracks that are not part of any group appear after all groups, in their
   * regular order.
   */
  groups?: TrackGroup[];
}

import { DEFAULT_SETTINGS, type Settings } from '../lib/settings';
import type { YouTubeTrack } from '../lib/types';

import {
  INITIAL_PLAYER_STATE,
  MAX_VOLUME_LEVEL,
  PAUSE_FADE_MS,
  type StateUpdater
} from './audioEngine';

/** Minimal typing for the YouTube IFrame Player API (loaded at runtime). */
interface YTPlayer {
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getVolume(): number;
  setVolume(volume: number): void;
  getPlayerState(): number;
  destroy(): void;
}

interface YTPlayerEvents {
  onReady?: () => void;
  onStateChange?: (event: { data: number }) => void;
  onError?: (event: { data: number }) => void;
}

interface YTPlayerOptions {
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, number>;
  events?: YTPlayerEvents;
}

interface YTNamespace {
  Player: new (element: HTMLElement, options: YTPlayerOptions) => YTPlayer;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/**
 * Playback engine for YouTube tracks, built on the IFrame Player API.
 *
 * The API script and the player are loaded lazily on first play, so the
 * bundle stays small and nothing is fetched until a YouTube track is
 * actually selected. Volume crossfades with the {@link AudioEngine} via the
 * shared crossfade target, matching the original site's 1.5 s fade.
 */
export class YouTubeEngine {
  private player: YTPlayer | null = null;
  private container: HTMLDivElement | null = null;
  private currentTrack: YouTubeTrack | null = null;
  private apiPromise: Promise<YTNamespace> | null = null;
  private fadeRafId = 0;
  private tickIntervalId = 0;
  private volume = INITIAL_PLAYER_STATE.volume;
  private crossfadeTarget: (() => void) | null = null;
  private onEnded: (() => void) | null = null;
  private settings: Settings = { ...DEFAULT_SETTINGS };
  /** True once another engine (or stop) took over; suppresses state reporting. */
  private replaced = false;
  private readonly setState: StateUpdater;

  constructor(setState: StateUpdater) {
    this.setState = setState;
  }

  updateSettings(settings: Settings): void {
    this.settings = { ...settings };
  }

  /** The DOM element the (hidden) player iframe is mounted into. */
  attach(container: HTMLDivElement): void {
    this.container = container;
  }

  setCrossfadeTarget(target: (() => void) | null): void {
    this.crossfadeTarget = target;
  }

  /** Called when the current video reaches its end (looping is decided by the app). */
  setOnEnded(handler: (() => void) | null): void {
    this.onEnded = handler;
  }

  play(track: YouTubeTrack): void {
    if (this.currentTrack?.id === track.id) {
      return;
    }
    this.replaced = false;
    this.currentTrack = track;
    this.setState((s) => ({
      ...s,
      current: track,
      isPlaying: false,
      isLoading: true,
      error: null,
      currentTime: 0,
      duration: 0
    }));
    void this.loadApi().then((YT) => {
      if (this.player === null) {
        if (this.container === null) {
          this.setState((s) => ({
            ...s,
            isLoading: false,
            error: 'YouTube player is not available'
          }));
          return;
        }
        this.player = new YT.Player(this.container, {
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, controls: 1, rel: 0, playsinline: 1 },
          events: {
            onReady: () => this.onPlayerReady(),
            onStateChange: (event) => this.onStateChange(event.data),
            onError: () => {
              this.setState((s) => ({
                ...s,
                isLoading: false,
                isPlaying: false,
                error: `Could not play “${track.title}”`
              }));
            }
          }
        });
      } else {
        this.player.loadVideoById({
          videoId: track.videoId,
          startSeconds: track.startSeconds ?? 0
        });
      }
    });
  }

  stop(): void {
    const { player } = this;
    // Suppress the ENDED event from stopVideo below (the app decides
    // looping/queue advancement only for a track that ended naturally).
    this.replaced = true;
    if (player !== null && this.settings.fadeOutMs > 0) {
      this.startFadeTo(0, this.settings.fadeOutMs, () => {
        player.stopVideo();
        this.currentTrack = null;
      });
    } else {
      this.cancelFade();
      if (player !== null) {
        player.stopVideo();
      }
      this.currentTrack = null;
    }
    this.stopTicking();
    this.setState((s) => ({ ...INITIAL_PLAYER_STATE, volume: s.volume }));
  }

  /**
   * Stand down: the other engine is taking over. Stop reporting player
   * state immediately; the video keeps playing until {@link fadeOut}.
   */
  standDown(): void {
    this.replaced = true;
    this.stopTicking();
  }

  /** Fades the player out (used when the other engine starts a track). */
  fadeOut(): void {
    const { player } = this;
    if (player === null) {
      return;
    }
    this.standDown();
    this.startFadeTo(0, this.settings.crossfadeMs, () => {
      player.stopVideo();
      this.currentTrack = null;
    });
  }

  /** Fades out and pauses (the video stays loaded, position kept). */
  pause(): void {
    const { player } = this;
    if (player === null) {
      return;
    }
    if (player.getPlayerState() !== window.YT?.PlayerState.PLAYING) {
      return;
    }
    this.stopTicking();
    this.setState((s) => ({ ...s, isPlaying: false }));
    this.startFadeTo(0, PAUSE_FADE_MS, () => {
      player.pauseVideo();
    });
  }

  /** Fades back in and resumes the paused video. */
  resume(): void {
    const { player } = this;
    if (player === null) {
      return;
    }
    if (player.getPlayerState() !== window.YT?.PlayerState.PAUSED) {
      return;
    }
    player.playVideo();
    // The PLAYING state change fades the volume back in.
  }

  /** Restarts the current video from the beginning (used for looping). */
  restart(): void {
    const { player } = this;
    if (player === null) {
      return;
    }
    player.seekTo(0, true);
    player.playVideo();
    this.setState((s) => ({ ...s, currentTime: 0 }));
  }

  setVolume(level: number): void {
    const clamped = Math.max(0, Math.min(MAX_VOLUME_LEVEL, Math.round(level)));
    this.volume = clamped;
    this.setState((s) => ({ ...s, volume: clamped }));
    const { player } = this;
    if (player !== null && this.fadeRafId === 0) {
      player.setVolume(Math.round(this.masterVolume(clamped) * 100));
    }
  }

  seek(time: number): void {
    const { player } = this;
    if (player !== null) {
      player.seekTo(time, true);
      this.setState((s) => ({ ...s, currentTime: time }));
    }
  }

  private masterVolume(level: number): number {
    const normalized = level / MAX_VOLUME_LEVEL;
    return normalized * normalized;
  }

  private loadApi(): Promise<YTNamespace> {
    if (this.apiPromise === null) {
      this.apiPromise = new Promise<YTNamespace>((resolve) => {
        const finish = () => {
          const yt = window.YT;
          if (yt !== undefined) {
            resolve(yt);
          }
        };
        if (window.YT !== undefined && window.YT.Player !== undefined) {
          finish();
          return;
        }
        window.onYouTubeIframeAPIReady = () => {
          finish();
        };
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        document.head.appendChild(script);
      });
    }
    return this.apiPromise;
  }

  private onPlayerReady(): void {
    const { player } = this;
    const track = this.currentTrack;
    if (player === null || track === null) {
      return;
    }
    player.setVolume(0);
    player.loadVideoById({
      videoId: track.videoId,
      startSeconds: track.startSeconds ?? 0
    });
  }

  private onStateChange(state: number): void {
    const yt = window.YT;
    if (yt === undefined) {
      return;
    }
    if (state === yt.PlayerState.PLAYING) {
      const { player } = this;
      const duration = player?.getDuration() ?? 0;
      this.setState((s) => ({
        ...s,
        isPlaying: true,
        isLoading: false,
        duration: duration > 0 ? duration : s.duration
      }));
      this.startTicking();
      // Fade in from the current (usually 0) volume to the master level.
      const target = Math.round(this.masterVolume(this.volume) * 100);
      const current = player?.getVolume() ?? 0;
      if (current < target) {
        this.startFadeTo(target, this.settings.fadeInMs);
      }
      this.crossfadeTarget?.();
    } else if (state === yt.PlayerState.PAUSED) {
      this.stopTicking();
      this.setState((s) => ({ ...s, isPlaying: false }));
    } else if (state === yt.PlayerState.ENDED) {
      this.stopTicking();
      if (this.replaced) {
        return;
      }
      // Looping vs. queue advancement is decided by the app.
      this.onEnded?.();
    } else if (state === yt.PlayerState.BUFFERING) {
      this.setState((s) => ({ ...s, isLoading: true }));
    }
  }

  private startFadeTo(target: number, ms: number, onDone?: () => void): void {
    const { player } = this;
    if (player === null) {
      return;
    }
    const from = player.getVolume();
    if (from === target) {
      onDone?.();
      return;
    }
    const start = performance.now();
    const duration = Math.max(1, ms);
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / duration);
      player.setVolume(Math.round(from + (target - from) * t));
      if (t < 1) {
        this.fadeRafId = requestAnimationFrame(step);
      } else {
        this.fadeRafId = 0;
        onDone?.();
      }
    };
    if (this.fadeRafId === 0) {
      this.fadeRafId = requestAnimationFrame(step);
    }
  }

  private cancelFade(): void {
    if (this.fadeRafId !== 0) {
      cancelAnimationFrame(this.fadeRafId);
      this.fadeRafId = 0;
    }
  }

  private startTicking(): void {
    if (this.tickIntervalId !== 0) {
      return;
    }
    this.tickIntervalId = window.setInterval(() => {
      const { player } = this;
      if (player === null || player.getPlayerState() !== window.YT?.PlayerState.PLAYING) {
        return;
      }
      const time = player.getCurrentTime();
      const duration = player.getDuration();
      this.setState((s) => ({
        ...s,
        currentTime: time,
        duration: duration > 0 ? duration : s.duration
      }));
    }, 250);
  }

  private stopTicking(): void {
    if (this.tickIntervalId !== 0) {
      window.clearInterval(this.tickIntervalId);
      this.tickIntervalId = 0;
    }
  }

  dispose(): void {
    this.stop();
    this.player?.destroy();
    this.player = null;
    this.container = null;
  }
}

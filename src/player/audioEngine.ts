import { DEFAULT_SETTINGS, type Settings } from '../lib/settings';
import type { AudioUrlTrack, LocalTrack, Track } from '../lib/types';

/** Fade used for play/pause (shorter than the crossfade). */
export const PAUSE_FADE_MS = 300;
/** The volume control is a 0–10 scale (N / L / M / H zones). */
export const MAX_VOLUME_LEVEL = 10;

export interface PlayerState {
  current: Track | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  /** 0–10, matching the original site's level control. */
  volume: number;
}

export const INITIAL_PLAYER_STATE: PlayerState = {
  current: null,
  isPlaying: false,
  isLoading: false,
  error: null,
  currentTime: 0,
  duration: 0,
  volume: 4
};

interface Fade {
  from: number;
  to: number;
  start: number;
  ms: number;
  onDone?: () => void;
}

type StateUpdater = (updater: (state: PlayerState) => PlayerState) => void;

export type { StateUpdater };

/**
 * Audio engine for local files and direct audio URLs.
 *
 * Two `HTMLAudioElement`s overlap during a track change: the incoming track
 * fades in while the outgoing one fades out. The master level is squared,
 * as in the original site, so the 0–10 scale feels perceptually even.
 *
 * When Web Audio is available the element is routed through a
 * gain → analyser graph: the analyser feeds the live output meter and the
 * gain node applies peak normalization (optional).
 *
 * The engine is framework-agnostic on purpose: it is created inside a React
 * effect (see `usePlayer`) so no impure work happens during render.
 */
export class AudioEngine {
  private activeAudio: HTMLAudioElement | null = null;
  private currentTrack: Track | null = null;
  private readonly fades = new Map<HTMLAudioElement, Fade>();
  private rafId = 0;
  private volume = INITIAL_PLAYER_STATE.volume;
  private crossfadeTarget: (() => void) | null = null;
  private onEnded: (() => void) | null = null;
  private settings: Settings = { ...DEFAULT_SETTINGS };

  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private normGain: GainNode | null = null;
  private readonly sources = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();
  private levelData: Float32Array<ArrayBuffer> | null = null;
  private meterRafId = 0;
  private level = 0;
  private smoothPeak = 0;

  private readonly setState: StateUpdater;

  constructor(setState: StateUpdater) {
    this.setState = setState;
  }

  updateSettings(settings: Settings): void {
    this.settings = { ...settings };
  }

  /**
   * Registers the other playback engine so that starting a track here fades
   * the other one out (and vice versa).
   */
  setCrossfadeTarget(target: (() => void) | null): void {
    this.crossfadeTarget = target;
  }

  /** Called when the current track reaches its end (looping is decided by the app). */
  setOnEnded(handler: (() => void) | null): void {
    this.onEnded = handler;
  }

  /**
   * Stand down: the other engine is taking over. Stop reporting player
   * state immediately; the element keeps playing until {@link fadeOut}.
   */
  standDown(): void {
    const audio = this.activeAudio;
    if (audio !== null) {
      this.detachStateHandlers(audio);
    }
  }

  /** Current output level 0–1 (0 when metering is unavailable). */
  getLevel(): number {
    return this.level;
  }

  /** True while the active element is routed through the analyser. */
  hasMetering(): boolean {
    return this.activeAudio !== null && this.sources.has(this.activeAudio);
  }

  /** Fades the current track out without releasing it to the other engine. */
  fadeOut(): void {
    const audio = this.activeAudio;
    if (audio !== null) {
      // The other engine owns the player state now: stop reporting.
      this.detachStateHandlers(audio);
      this.startFade(audio, 0, this.settings.crossfadeMs, () => {
        this.releaseAudio(audio);
        if (audio === this.activeAudio) {
          this.activeAudio = null;
          this.currentTrack = null;
        }
      });
    }
  }

  play(track: Track): void {
    if (this.currentTrack?.id === track.id) {
      return;
    }
    if (track.kind === 'local' || track.kind === 'audio-url') {
      this.playLocal(track);
    }
    // YouTube tracks are handled by the YouTube engine (see below).
  }

  /** Fades out and pauses (the track stays loaded, position kept). */
  pause(): void {
    const audio = this.activeAudio;
    if (audio === null || audio.paused) {
      return;
    }
    this.stopMeterLoop();
    this.startFade(audio, 0, PAUSE_FADE_MS, () => {
      if (audio === this.activeAudio) {
        audio.pause();
      }
    });
    this.setState((s) => ({ ...s, isPlaying: false }));
  }

  /** Fades back in and resumes the paused track. */
  resume(): void {
    const audio = this.activeAudio;
    if (audio === null || !audio.paused) {
      return;
    }
    void audio.play().then(
      () => {
        this.setState((s) => ({ ...s, isPlaying: true }));
        this.startFade(audio, this.masterVolume(this.volume), PAUSE_FADE_MS);
        this.startMeterLoop();
      },
      () => {
        this.setState((s) => ({
          ...s,
          error: `Could not resume “${this.currentTrack?.title ?? 'track'}”`
        }));
      }
    );
  }

  /** Restarts the current track from the beginning (looping, replay via queue). */
  restart(): void {
    const audio = this.activeAudio;
    if (audio === null) {
      return;
    }
    audio.currentTime = 0;
    void audio.play().then(
      () => {
        // The track may have been paused; the UI must reflect the new state.
        this.setState((s) => ({ ...s, isPlaying: true, isLoading: false, error: null }));
      },
      () => {
        this.setState((s) => ({
          ...s,
          isPlaying: false,
          error: `Could not play “${this.currentTrack?.title ?? 'track'}”`
        }));
      }
    );
    this.setState((s) => ({ ...s, currentTime: 0 }));
    this.startMeterLoop();
  }

  /** Fades out over the configured fade-out time, then stops. */
  stop(): void {
    const audio = this.activeAudio;
    if (audio !== null) {
      // The player state is reset below; the element must stop reporting.
      this.detachStateHandlers(audio);
    }
    if (audio !== null && !audio.paused && this.settings.fadeOutMs > 0) {
      this.startFade(audio, 0, this.settings.fadeOutMs, () => {
        this.releaseAudio(audio);
        if (audio === this.activeAudio) {
          this.activeAudio = null;
          this.currentTrack = null;
        }
      });
    } else {
      this.stopFadeLoop();
      this.fades.clear();
      if (audio !== null) {
        this.releaseAudio(audio);
        this.activeAudio = null;
      }
      this.currentTrack = null;
    }
    this.stopMeterLoop();
    this.setState((s) => ({ ...INITIAL_PLAYER_STATE, volume: s.volume }));
  }

  setVolume(level: number): void {
    const clamped = Math.max(0, Math.min(MAX_VOLUME_LEVEL, Math.round(level)));
    this.volume = clamped;
    this.setState((s) => ({ ...s, volume: clamped }));
    const audio = this.activeAudio;
    // While a fade is running the fade loop owns the element's volume.
    if (audio !== null && !this.fades.has(audio)) {
      audio.volume = this.masterVolume(clamped);
    }
  }

  seek(time: number): void {
    const audio = this.activeAudio;
    if (audio !== null) {
      audio.currentTime = time;
      this.setState((s) => ({ ...s, currentTime: time }));
    }
  }

  dispose(): void {
    this.stopFadeLoop();
    this.fades.clear();
    this.stopMeterLoop();
    const audio = this.activeAudio;
    if (audio !== null) {
      this.releaseAudio(audio);
      this.activeAudio = null;
    }
    this.currentTrack = null;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.analyser = null;
    this.normGain = null;
    this.levelData = null;
  }

  private masterVolume(level: number): number {
    const normalized = level / MAX_VOLUME_LEVEL;
    return normalized * normalized;
  }

  private stopFadeLoop(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private startFade(
    audio: HTMLAudioElement,
    to: number,
    ms: number,
    onDone?: () => void
  ): void {
    const fade: Fade = {
      from: audio.volume,
      to,
      start: performance.now(),
      ms: Math.max(1, ms)
    };
    if (onDone !== undefined) {
      fade.onDone = onDone;
    }
    this.fades.set(audio, fade);
    if (this.rafId === 0) {
      this.rafId = requestAnimationFrame(() => this.tickFades());
    }
  }

  private tickFades(): void {
    const now = performance.now();
    let active = false;
    for (const [audio, fade] of this.fades) {
      const t = Math.min(1, (now - fade.start) / fade.ms);
      audio.volume = fade.from + (fade.to - fade.from) * t;
      if (t >= 1) {
        this.fades.delete(audio);
        fade.onDone?.();
      } else {
        active = true;
      }
    }
    this.rafId = active ? requestAnimationFrame(() => this.tickFades()) : 0;
  }

  private releaseAudio(audio: HTMLAudioElement): void {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  /**
   * Detaches the state-reporting handlers from an element that is no longer
   * the active track (crossfade tail, stop, or replaced by the other engine).
   */
  private detachStateHandlers(audio: HTMLAudioElement): void {
    audio.ontimeupdate = null;
    audio.onloadedmetadata = null;
    audio.onended = null;
    audio.onerror = null;
  }

  /**
   * Routes the element through the Web Audio graph (gain → analyser →
   * destination). Fails silently for cross-origin sources without CORS, in
   * which case metering/normalization is simply unavailable.
   */
  private ensureGraph(audio: HTMLAudioElement): void {
    if (this.ctx === null) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctor === undefined) {
        return;
      }
      const ctx = new Ctor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const normGain = ctx.createGain();
      normGain.gain.value = 1;
      normGain.connect(analyser);
      analyser.connect(ctx.destination);
      this.ctx = ctx;
      this.analyser = analyser;
      this.normGain = normGain;
      this.levelData = new Float32Array(analyser.fftSize);
    }
    const { ctx } = this;
    const { normGain } = this;
    if (ctx === null || normGain === null || this.sources.has(audio)) {
      return;
    }
    try {
      const source = ctx.createMediaElementSource(audio);
      source.connect(normGain);
      this.sources.set(audio, source);
    } catch {
      // No metering for this element (CORS or already connected).
    }
  }

  private startMeterLoop(): void {
    if (this.meterRafId !== 0) {
      return;
    }
    const step = () => {
      this.meterRafId = requestAnimationFrame(step);
      const { analyser } = this;
      const data = this.levelData;
      const { ctx } = this;
      if (analyser === null || data === null || ctx === null) {
        this.level = 0;
        return;
      }
      analyser.getFloatTimeDomainData(data);
      let peak = 0;
      for (let i = 0; i < data.length; i++) {
        const v = Math.abs(data[i] ?? 0);
        if (v > peak) {
          peak = v;
        }
      }
      this.level = peak;
      if (this.settings.normalize) {
        // Fast attack, slow release — keeps the perceived level steady.
        this.smoothPeak = Math.max(peak, this.smoothPeak * 0.95);
        if (this.smoothPeak > 0.001) {
          const gain = Math.min(6, Math.max(0.25, 0.85 / this.smoothPeak));
          this.normGain?.gain.setTargetAtTime(gain, ctx.currentTime, 0.05);
        }
      } else if (this.normGain !== null && this.normGain.gain.value !== 1) {
        this.smoothPeak = 0;
        this.normGain.gain.setTargetAtTime(1, ctx.currentTime, 0.05);
      }
    };
    this.meterRafId = requestAnimationFrame(step);
  }

  private stopMeterLoop(): void {
    if (this.meterRafId !== 0) {
      cancelAnimationFrame(this.meterRafId);
      this.meterRafId = 0;
    }
    this.level = 0;
  }

  private playLocal(track: LocalTrack | AudioUrlTrack): void {
    const outgoing = this.activeAudio;
    const incoming = new Audio(track.url);
    this.activeAudio = incoming;
    this.currentTrack = track;
    incoming.preload = 'auto';
    incoming.volume = 0;
    this.ensureGraph(incoming);
    void this.ctx?.resume().catch(() => undefined);
    // The outgoing element only provides the crossfade audio from now on;
    // detach its handlers so it can't overwrite the new track's state.
    if (outgoing !== null && outgoing !== incoming) {
      this.detachStateHandlers(outgoing);
    }

    incoming.onloadedmetadata = () => {
      this.setState((s) => ({ ...s, duration: incoming.duration, isLoading: false }));
    };
    incoming.ontimeupdate = () => {
      const { duration } = incoming;
      this.setState((s) => ({
        ...s,
        currentTime: incoming.currentTime,
        duration: Number.isFinite(duration) && duration > 0 ? duration : s.duration
      }));
    };
    incoming.onended = () => {
      // Looping vs. queue advancement is decided by the app.
      this.onEnded?.();
    };
    incoming.onerror = () => {
      this.setState((s) => ({
        ...s,
        isLoading: false,
        isPlaying: false,
        error: `Could not play “${track.title}”`
      }));
    };

    this.setState((s) => ({
      ...s,
      current: track,
      isPlaying: false,
      isLoading: true,
      error: null,
      currentTime: 0,
      duration: 0
    }));

    void incoming.play().then(
      () => {
        this.setState((s) => ({ ...s, isPlaying: true, isLoading: false }));
        this.startFade(incoming, this.masterVolume(this.volume), this.settings.fadeInMs);
        if (outgoing !== null && outgoing !== incoming) {
          this.startFade(outgoing, 0, this.settings.crossfadeMs, () =>
            this.releaseAudio(outgoing)
          );
        }
        this.startMeterLoop();
        this.crossfadeTarget?.();
      },
      () => {
        this.setState((s) => ({
          ...s,
          isLoading: false,
          error: `Could not play “${track.title}”`
        }));
      }
    );
  }
}

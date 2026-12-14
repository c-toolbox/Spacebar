import type { AudioUrlTrack, LocalTrack, Track } from '../lib/types'

/** Crossfade duration, like the original site (1.5 s). */
export const FADE_MS = 1500
/** The volume control is a 0–10 scale (N / L / M / H zones). */
export const MAX_VOLUME_LEVEL = 10

export interface PlayerState {
  current: Track | null
  isPlaying: boolean
  isLoading: boolean
  error: string | null
  currentTime: number
  duration: number
  /** 0–10, matching the original site's level control. */
  volume: number
}

export const INITIAL_PLAYER_STATE: PlayerState = {
  current: null,
  isPlaying: false,
  isLoading: false,
  error: null,
  currentTime: 0,
  duration: 0,
  volume: 4
}

interface Fade {
  from: number
  to: number
  start: number
  onDone?: () => void
}

type StateUpdater = (updater: (state: PlayerState) => PlayerState) => void

export type { StateUpdater }

/**
 * Audio engine for local files and direct audio URLs.
 *
 * Two `HTMLAudioElement`s overlap during a track change: the incoming track
 * fades in while the outgoing one fades out. The master level is squared,
 * as in the original site, so the 0–10 scale feels perceptually even.
 *
 * The engine is framework-agnostic on purpose: it is created inside a React
 * effect (see `usePlayer`) so no impure work happens during render.
 */
export class AudioEngine {
  private activeAudio: HTMLAudioElement | null = null
  private currentTrack: Track | null = null
  private readonly fades = new Map<HTMLAudioElement, Fade>()
  private rafId = 0
  private volume = INITIAL_PLAYER_STATE.volume
  private crossfadeTarget: (() => void) | null = null
  private readonly setState: StateUpdater

  constructor(setState: StateUpdater) {
    this.setState = setState
  }

  /**
   * Registers the other playback engine so that starting a track here fades
   * the other one out (and vice versa).
   */
  setCrossfadeTarget(target: (() => void) | null): void {
    this.crossfadeTarget = target
  }

  /** Fades the current track out without releasing it to the other engine. */
  fadeOut(): void {
    const audio = this.activeAudio
    if (audio !== null) {
      this.startFade(audio, 0, () => {
        this.releaseAudio(audio)
        if (audio === this.activeAudio) {
          this.activeAudio = null
          this.currentTrack = null
        }
      })
    }
    this.setState((s) => ({ ...s, isPlaying: false }))
  }

  play(track: Track): void {
    if (this.currentTrack?.id === track.id) {
      return
    }
    if (track.kind === 'local' || track.kind === 'audio-url') {
      this.playLocal(track)
    }
    // YouTube tracks are handled by the YouTube engine (see below).
  }

  stop(): void {
    this.stopFadeLoop()
    this.fades.clear()
    const audio = this.activeAudio
    if (audio !== null) {
      this.releaseAudio(audio)
      this.activeAudio = null
    }
    this.currentTrack = null
    this.setState((s) => ({ ...INITIAL_PLAYER_STATE, volume: s.volume }))
  }

  setVolume(level: number): void {
    const clamped = Math.max(0, Math.min(MAX_VOLUME_LEVEL, Math.round(level)))
    this.volume = clamped
    this.setState((s) => ({ ...s, volume: clamped }))
    const audio = this.activeAudio
    // While a fade is running the fade loop owns the element's volume.
    if (audio !== null && !this.fades.has(audio)) {
      audio.volume = this.masterVolume(clamped)
    }
  }

  seek(time: number): void {
    const audio = this.activeAudio
    if (audio !== null) {
      audio.currentTime = time
      this.setState((s) => ({ ...s, currentTime: time }))
    }
  }

  dispose(): void {
    this.stop()
  }

  private masterVolume(level: number): number {
    const normalized = level / MAX_VOLUME_LEVEL
    return normalized * normalized
  }

  private stopFadeLoop(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
  }

  private startFade(audio: HTMLAudioElement, to: number, onDone?: () => void): void {
    const fade: Fade = {
      from: audio.volume,
      to,
      start: performance.now()
    }
    if (onDone !== undefined) {
      fade.onDone = onDone
    }
    this.fades.set(audio, fade)
    if (this.rafId === 0) {
      this.rafId = requestAnimationFrame(() => this.tickFades())
    }
  }

  private tickFades(): void {
    const now = performance.now()
    let active = false
    for (const [audio, fade] of this.fades) {
      const t = Math.min(1, (now - fade.start) / FADE_MS)
      audio.volume = fade.from + (fade.to - fade.from) * t
      if (t >= 1) {
        this.fades.delete(audio)
        fade.onDone?.()
      } else {
        active = true
      }
    }
    this.rafId = active ? requestAnimationFrame(() => this.tickFades()) : 0
  }

  private releaseAudio(audio: HTMLAudioElement): void {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }

  private playLocal(track: LocalTrack | AudioUrlTrack): void {
    const outgoing = this.activeAudio
    const incoming = new Audio(track.url)
    this.activeAudio = incoming
    this.currentTrack = track
    incoming.preload = 'auto'
    incoming.volume = 0

    incoming.onloadedmetadata = () => {
      this.setState((s) => ({ ...s, duration: incoming.duration, isLoading: false }))
    }
    incoming.ontimeupdate = () => {
      this.setState((s) => ({
        ...s,
        currentTime: incoming.currentTime,
        duration: incoming.duration > 0 ? incoming.duration : s.duration
      }))
    }
    incoming.onended = () => {
      // Loop the track, like the original site.
      incoming.currentTime = 0
      void incoming.play().catch(() => undefined)
    }
    incoming.onerror = () => {
      this.setState((s) => ({
        ...s,
        isLoading: false,
        isPlaying: false,
        error: `Could not play “${track.title}”`
      }))
    }

    this.setState((s) => ({
      ...s,
      current: track,
      isPlaying: false,
      isLoading: true,
      error: null,
      currentTime: 0,
      duration: 0
    }))

    void incoming.play().then(
      () => {
        this.setState((s) => ({ ...s, isPlaying: true, isLoading: false }))
        this.startFade(incoming, this.masterVolume(this.volume))
        if (outgoing !== null && outgoing !== incoming) {
          this.startFade(outgoing, 0, () => this.releaseAudio(outgoing))
        }
        this.crossfadeTarget?.()
      },
      () => {
        this.setState((s) => ({
          ...s,
          isLoading: false,
          error: `Could not play “${track.title}”`
        }))
      }
    )
  }
}
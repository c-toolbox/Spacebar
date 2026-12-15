import { useCallback, useEffect, useRef, useState } from 'react'

export interface Settings {
  /** How long tracks overlap when switching (ms). */
  crossfadeMs: number
  /** Fade-in duration when a track starts from silence (ms). */
  fadeInMs: number
  /** Fade-out duration when playback is stopped (ms). */
  fadeOutMs: number
  /** Restart the track when it ends instead of advancing the queue. */
  loop: boolean
  /** Apply peak normalization to local audio (Web Audio). */
  normalize: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  crossfadeMs: 1500,
  fadeInMs: 1500,
  fadeOutMs: 1500,
  loop: true,
  normalize: false
}

const STORAGE_KEY = 'openspace-music-settings'

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) {
      return DEFAULT_SETTINGS
    }
    const parsed = JSON.parse(raw) as Partial<Settings>
    return { ...DEFAULT_SETTINGS, ...parsed }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage unavailable (private mode) — settings just won't persist.
  }
}

/**
 * Player settings, persisted to localStorage. `settingsRef` always holds the
 * latest value so event handlers and engines can read it without
 * re-subscribing.
 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const settingsRef = useRef(settings)

  useEffect(() => {
    settingsRef.current = settings
    saveSettings(settings)
  }, [settings])

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => ({ ...current, ...patch }))
  }, [])

  return { settings, settingsRef, update }
}
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from './api';

export interface Settings {
  /** How long tracks overlap when switching (ms). */
  crossfadeMs: number;
  /** Fade-in duration when a track starts from silence (ms). */
  fadeInMs: number;
  /** Fade-out duration when playback is stopped (ms). */
  fadeOutMs: number;
  /** Restart the track when it ends instead of advancing the queue. */
  loop: boolean;
  /** Apply peak normalization to local audio (Web Audio). */
  normalize: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  crossfadeMs: 1500,
  fadeInMs: 1500,
  fadeOutMs: 1500,
  loop: true,
  normalize: false
};

/**
 * URL parameters that pre-load a venue setup (dome, VR arena, ...).
 * Times are in seconds, booleans are on/off:
 *
 *   ?playlist=Techno&crossfade=2&fadeIn=1&fadeOut=1&loop=off&normalize=on
 *
 * `playlist` selects the playlist (by id or name); the rest override the
 * settings stored on the server for this session.
 */
export function parseUrlSettings(search: string): Partial<Settings> {
  const params = new URLSearchParams(search);
  const result: Partial<Settings> = {};
  const seconds = (key: string): number | null => {
    const raw = params.get(key);
    if (raw === null) {
      return null;
    }
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? Math.min(value, 30) : null;
  };
  const flag = (key: string): boolean | null => {
    const raw = params.get(key);
    if (raw === null) {
      return null;
    }
    if (raw === 'on' || raw === 'true' || raw === '1') {
      return true;
    }
    if (raw === 'off' || raw === 'false' || raw === '0') {
      return false;
    }
    return null;
  };
  const crossfade = seconds('crossfade');
  if (crossfade !== null) {
    result.crossfadeMs = crossfade * 1000;
  }
  const fadeIn = seconds('fadeIn');
  if (fadeIn !== null) {
    result.fadeInMs = fadeIn * 1000;
  }
  const fadeOut = seconds('fadeOut');
  if (fadeOut !== null) {
    result.fadeOutMs = fadeOut * 1000;
  }
  const loop = flag('loop');
  if (loop !== null) {
    result.loop = loop;
  }
  const normalize = flag('normalize');
  if (normalize !== null) {
    result.normalize = normalize;
  }
  return result;
}

const SAVE_DEBOUNCE_MS = 400;

/**
 * Player settings, persisted as a JSON file on the backend
 * (data/settings.json). URL parameters (see {@link parseUrlSettings})
 * override the stored values for the current session. `settingsRef` always
 * holds the latest value so event handlers and engines can read it without
 * re-subscribing.
 */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const settingsRef = useRef(settings);

  // Load the stored settings once, then apply the URL overrides.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let base: Settings = DEFAULT_SETTINGS;
      try {
        const stored = await api.getSettings();
        if (stored !== null) {
          base = { ...DEFAULT_SETTINGS, ...stored };
        }
      } catch {
        // Backend unavailable — fall back to defaults for this session.
      }
      if (cancelled) {
        return;
      }
      setSettings({ ...base, ...parseUrlSettings(window.location.search) });
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Persist changes (debounced) once the initial load has happened.
  useEffect(() => {
    if (!loaded) {
      return;
    }
    const timer = setTimeout(() => {
      void api.saveSettings(settings).catch(() => {
        // Backend unavailable — settings still apply for this session.
      });
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [settings, loaded]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  return { settings, settingsRef, loaded, update };
}

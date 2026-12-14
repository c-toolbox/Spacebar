import { useCallback, useEffect, useRef, useState } from 'react'

import type { Track } from '../lib/types'

import { AudioEngine, INITIAL_PLAYER_STATE, type PlayerState } from './audioEngine'

/**
 * React binding for the {@link AudioEngine}. The engine is created inside an
 * effect (and disposed on unmount) so that no impure work happens during
 * render; the hook only exposes stable callbacks and the player state.
 */
export function usePlayer() {
  const [state, setState] = useState<PlayerState>(INITIAL_PLAYER_STATE)
  const engineRef = useRef<AudioEngine | null>(null)

  useEffect(() => {
    const engine = new AudioEngine(setState)
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  const play = useCallback((track: Track) => {
    engineRef.current?.play(track)
  }, [])

  const stop = useCallback(() => {
    engineRef.current?.stop()
  }, [])

  const setVolume = useCallback((level: number) => {
    engineRef.current?.setVolume(level)
  }, [])

  const seek = useCallback((time: number) => {
    engineRef.current?.seek(time)
  }, [])

  return { state, play, stop, setVolume, seek }
}
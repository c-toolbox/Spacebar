import { type RefObject, useEffect, useRef } from 'react';

import { AudioEngine, type StateUpdater } from './audioEngine';
import { YouTubeEngine } from './youtubeEngine';

/**
 * Creates an {@link AudioEngine} bound to the given state updater and
 * disposes it on unmount. The engine is created inside an effect (so no
 * impure work happens during render) and exposed through a ref, following
 * the standard "external store" pattern.
 */
export function useAudioPlayer(setState: StateUpdater): RefObject<AudioEngine | null> {
  const engineRef = useRef<AudioEngine | null>(null);

  useEffect(() => {
    const created = new AudioEngine(setState);
    engineRef.current = created;
    return () => {
      created.dispose();
      engineRef.current = null;
    };
  }, [setState]);

  return engineRef;
}

/**
 * Creates a {@link YouTubeEngine} bound to the given state updater and
 * mounts its hidden player into the container element.
 */
export function useYouTubePlayer(
  setState: StateUpdater,
  containerRef: RefObject<HTMLDivElement | null>
): RefObject<YouTubeEngine | null> {
  const engineRef = useRef<YouTubeEngine | null>(null);

  useEffect(() => {
    const created = new YouTubeEngine(setState);
    const container = containerRef.current;
    if (container !== null) {
      created.attach(container);
    }
    engineRef.current = created;
    return () => {
      created.dispose();
      engineRef.current = null;
    };
  }, [setState, containerRef]);

  return engineRef;
}

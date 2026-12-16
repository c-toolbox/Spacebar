import { useEffect, useRef } from 'react';

interface VolumeMeterProps {
  /** Returns the current output level 0–1, or null when metering is unavailable. */
  getLevel: () => number | null;
}

/**
 * Live output meter rendered as a dark overlay on the volume slider track.
 * The fill snaps up with the engine's analyser peak and fades down slowly
 * (classic VU ballistics), driven by a rAF loop — no React re-renders per
 * frame. When metering is unavailable (YouTube, cross-origin audio without
 * Web Audio) the overlay is hidden entirely.
 */
export function VolumeMeter({ getLevel }: VolumeMeterProps) {
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let display = 0;
    const step = () => {
      raf = requestAnimationFrame(step);
      const fill = fillRef.current;
      if (fill === null) {
        return;
      }
      const level = getLevel();
      if (level === null) {
        display = 0;
        if (fill.style.display !== 'none') {
          fill.style.display = 'none';
        }
        return;
      }
      if (fill.style.display === 'none') {
        fill.style.display = '';
      }
      // Fast attack, slow release.
      display = level > display ? level : Math.max(level, display * 0.93);
      fill.style.setProperty('--vu-level', `${Math.min(1, display) * 100}`);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [getLevel]);

  return (
    <div className={'volume-meter'} aria-hidden={'true'}>
      <div ref={fillRef} className={'volume-meter-fill'} />
    </div>
  );
}

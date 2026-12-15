import { useEffect, useRef } from 'react'

const BAR_COUNT = 5

interface VolumeMeterProps {
  /** Returns the current output level 0–1, or null when metering is unavailable. */
  getLevel: () => number | null
  isPlaying: boolean
}

/**
 * Live output meter: five bars driven by the engine's analyser peak while
 * local audio plays. Without metering (e.g. YouTube) the bars fall back to a
 * gentle CSS pulse so "something is playing" is still visible.
 *
 * Bar heights are written to the DOM directly from a rAF loop — no React
 * re-renders per frame.
 */
export function VolumeMeter({ getLevel, isPlaying }: VolumeMeterProps) {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (root === null) {
      return
    }
    const bars = Array.from(root.children) as HTMLElement[]
    const smooths = new Array<number>(BAR_COUNT).fill(0)
    let raf = 0
    const step = () => {
      raf = requestAnimationFrame(step)
      const level = getLevel()
      const mode = level === null ? 'pulse' : 'live'
      if (root.dataset['mode'] !== mode) {
        root.dataset['mode'] = mode
      }
      if (level === null) {
        return
      }
      for (let i = 0; i < bars.length; i++) {
        const bar = bars[i]
        if (bar === undefined) {
          continue
        }
        // Slightly different targets per bar for a less mechanical look.
        const target = Math.min(1, level * (1.2 - i * 0.08))
        const previous = smooths[i] ?? 0
        smooths[i] = Math.max(target, previous * 0.88)
        bar.style.transform = `scaleY(${Math.max(0.06, smooths[i] ?? 0)})`
      }
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
    }
  }, [getLevel])

  return (
    <div
      ref={rootRef}
      className={`vu-meter${isPlaying ? ' vu-meter--playing' : ''}`}
      data-mode={"pulse"}
      aria-hidden={"true"}
    >
      {Array.from({ length: BAR_COUNT }, (_, i) => (
        <span key={i} className={"vu-bar"} />
      ))}
    </div>
  )
}
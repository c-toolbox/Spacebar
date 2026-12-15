import { useEffect, useRef } from 'react'
import { Box, Group, Text } from '@mantine/core'

const DB_MIN = -60
const DB_TICKS = [-60, -50, -40, -30, -20, -10, 0] as const

interface VolumeMeterProps {
  /** Returns the current output level 0–1, or null when metering is unavailable. */
  getLevel: () => number | null
  isPlaying: boolean
}

/**
 * Live output meter: a single bar showing the current output level on a
 * −60…0 dB scale (green → yellow → red). The fill is driven by the engine's
 * analyser peak via a rAF loop — no React re-renders per frame. Without
 * metering (e.g. YouTube) the bar falls back to a gentle CSS pulse so
 * "something is playing" is still visible.
 */
export function VolumeMeter({getLevel, isPlaying}: VolumeMeterProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let raf = 0
    let smooth = 0
    const step = () => {
      raf = requestAnimationFrame(step)
      const level = getLevel()
      const root = rootRef.current
      const mode = level === null ? 'pulse' : 'live'
      if (root !== null && root.dataset['mode'] !== mode) {
        root.dataset['mode'] = mode
      }
      if (level === null) {
        return
      }
      smooth = Math.max(Math.min(1, level), smooth * 0.88)
      const db = 20 * Math.log10(Math.max(smooth, 1e-6))
      const pct = Math.min(100, Math.max(0, ((db - DB_MIN) / -DB_MIN) * 100))
      coverRef.current?.style.setProperty('width', `${100 - pct}%`)
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
    }
  }, [getLevel])

  return (
    <Box
      ref={rootRef}
      className={isPlaying ? 'vu-meter--playing' : undefined}
      data-mode={"pulse"}
      w={"100%"}
      aria-hidden={"true"}
    >
      <Box
        pos={"relative"}
        style={{
          height: 12,
          borderRadius: 4,
          overflow: 'hidden',
          border: '1px solid var(--mantine-color-dark-5)',
          backgroundColor: 'var(--mantine-color-dark-8)'
        }}
      >
        <Box
          component={"div"}
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(90deg, #19ff19 0%, #19ff19 55%, #e1ff19 75%, #ffd219 88%, #ff1919 100%)'
          }}
        />
        <Box
          component={"div"}
          ref={coverRef}
          className={"vu-cover"}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: 0,
            width: '100%',
            backgroundColor: 'var(--mantine-color-dark-8)'
          }}
        />
      </Box>
      <Group justify={"space-between"} mt={2} style={{fontSize: 9}}>
        {DB_TICKS.map((db) => (
          <Text key={db} fz={9} c={"dimmed"} style={{lineHeight: 1}}>
            {db}
          </Text>
        ))}
      </Group>
    </Box>
  )
}
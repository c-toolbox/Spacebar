import { useCallback } from 'react'
import {
  Button,
  Group,
  Modal,
  Slider,
  Stack,
  Switch,
  Text,
} from '@mantine/core'

import type { Settings } from '../lib/settings'

interface SettingsModalProps {
  opened: boolean
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
  onClose: () => void
}

interface FadeFieldProps {
  label: string
  valueMs: number
  onChange: (ms: number) => void
}

function FadeField({ label, valueMs, onChange }: FadeFieldProps) {
  const value = valueMs / 1000
  return (
    <label className={"settings-field"}>
      <Group justify={"space-between"}>
        <Text size={"sm"} fw={500}>
          {label}
        </Text>
        <Text size={"sm"} c={"dimmed"}>
          {value.toFixed(1)} s
        </Text>
      </Group>
      <Slider
        min={0}
        max={10}
        step={0.5}
        value={value}
        onChange={(next) => onChange(next * 1000)}
        aria-label={label}
      />
    </label>
  )
}

/** Player settings: fade durations, looping and peak normalization. */
export function SettingsModal({ opened, settings, onChange, onClose }: SettingsModalProps) {
  const setCrossfade = useCallback(
    (ms: number) => onChange({ crossfadeMs: ms }),
    [onChange]
  )
  const setFadeIn = useCallback((ms: number) => onChange({ fadeInMs: ms }), [onChange])
  const setFadeOut = useCallback((ms: number) => onChange({ fadeOutMs: ms }), [onChange])

  return (
    <Modal opened={opened} onClose={onClose} title={"Player settings"} centered>
      <Stack gap={"lg"}>
        <FadeField
          label={"Crossfade between tracks"}
          valueMs={settings.crossfadeMs}
          onChange={setCrossfade}
        />
        <FadeField label={"Fade in"} valueMs={settings.fadeInMs} onChange={setFadeIn} />
        <FadeField label={"Fade out (stop)"} valueMs={settings.fadeOutMs} onChange={setFadeOut} />
        <Group justify={"space-between"} align={"center"}>
          <div>
            <Text size={"sm"} fw={500}>
              Loop track
            </Text>
            <Text size={"xs"} c={"dimmed"}>
              Replay the track when it ends instead of advancing the queue
            </Text>
          </div>
          <Switch
            checked={settings.loop}
            onChange={(event) => onChange({ loop: event.currentTarget.checked })}
            aria-label={"Loop track"}
          />
        </Group>
        <Group justify={"space-between"} align={"center"}>
          <div>
            <Text size={"sm"} fw={500}>
              Peak normalizer
            </Text>
            <Text size={"xs"} c={"dimmed"}>
              Levels local audio so tracks play at a similar loudness
            </Text>
          </div>
          <Switch
            checked={settings.normalize}
            onChange={(event) => onChange({ normalize: event.currentTarget.checked })}
            aria-label={"Peak normalizer"}
          />
        </Group>
        <Group justify={"flex-end"}>
          <Button onClick={onClose}>Done</Button>
        </Group>
      </Stack>
    </Modal>
  )
}
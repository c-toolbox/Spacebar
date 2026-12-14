import { useMemo, useState } from 'react'
import { Group, Select, Title } from '@mantine/core'

import { NowPlaying } from './components/NowPlaying'
import { TrackGrid } from './components/TrackGrid'
import { VolumeControl } from './components/VolumeControl'
import { discoverLocalPlaylists } from './lib/music'
import type { Track } from './lib/types'
import { usePlayer } from './player/usePlayer'

function App() {
  const playlists = useMemo(() => discoverLocalPlaylists(), [])
  const [selectedPlaylist, setSelectedPlaylist] = useState<string | null>(
    playlists[0]?.name ?? null
  )
  const player = usePlayer()
  const { state } = player

  const currentPlaylist = playlists.find((p) => p.name === selectedPlaylist) ?? null
  const progress = state.duration > 0 ? state.currentTime / state.duration : 0

  return (
    <div className={"app"}>
      <header className={"app-header"}>
        <Group gap={"sm"} align={"center"}>
          <Title order={2} fw={600}>
            Sound control for OpenSpace
          </Title>
          <Select
            aria-label={"Playlist"}
            data={playlists.map((p) => p.name)}
            value={selectedPlaylist}
            onChange={setSelectedPlaylist}
            className={"playlist-select"}
          />
        </Group>
      </header>
      <main className={"app-main"}>
        <NowPlaying
          track={state.current}
          isPlaying={state.isPlaying}
          isLoading={state.isLoading}
          error={state.error}
          currentTime={state.currentTime}
          duration={state.duration}
          onSeek={player.seek}
          onStop={player.stop}
        />
        <TrackGrid
          tracks={currentPlaylist?.tracks ?? []}
          activeId={state.current?.id ?? null}
          loadingId={state.isLoading ? (state.current?.id ?? null) : null}
          progress={progress}
          onSelect={(track: Track) => player.play(track)}
        />
      </main>
      <aside className={"app-volume"} aria-label={"Volume control"}>
        <VolumeControl volume={state.volume} onChange={player.setVolume} />
      </aside>
    </div>
  )
}

export default App

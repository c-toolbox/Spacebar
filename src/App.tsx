import { Group, Text, Title } from '@mantine/core'

function App() {
  return (
    <div className={"app"}>
      <header className={"app-header"}>
        <Group gap={"xs"}>
          <Title order={2} fw={600}>
            Sound control for OpenSpace
          </Title>
        </Group>
      </header>
      <main className={"app-main"}>
        <Text c={"dimmed"}>Loading…</Text>
      </main>
      <aside className={"app-volume"} aria-label={"Volume control"}>
        {/* Volume control lands here */}
      </aside>
    </div>
  )
}

export default App

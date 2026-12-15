import { type FormEvent,useState } from 'react'
import {
  Button,
  Center,
  Group,
  Paper,
  PasswordInput,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { IconLock } from '@tabler/icons-react'

interface PasswordGateProps {
  password: string
  onSuccess: () => void
}

/**
 * Full-screen password gate shown before the player when a password is
 * configured via `VITE_PASSWORD` in `.env`. The unlock is kept in
 * sessionStorage, so a refresh within the session doesn't ask again.
 */
export function PasswordGate({ password, onSuccess }: PasswordGateProps) {
  const [value, setValue] = useState('')
  const [error, setError] = useState(false)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (value === password) {
      sessionStorage.setItem('openspace-music-auth', 'granted')
      onSuccess()
    } else {
      setError(true)
    }
  }

  return (
    <Center h={"100dvh"} p={"md"}>
      <Paper shadow={"md"} radius={"md"} withBorder p={"xl"} style={{width: 'min(24rem, 100%)'}}>
        <Group justify={"center"}>
          <IconLock size={40} stroke={1.5} />
        </Group>
        <Title order={3} ta={"center"}>
          OpenSpace Sound Control
        </Title>
        <Text c={"dimmed"} ta={"center"} size={"sm"}>
          Enter the password to continue
        </Text>
        <form onSubmit={handleSubmit}>
          <Stack>
            <PasswordInput
              placeholder={"Password"}
              value={value}
              onChange={(event) => {
                setValue(event.currentTarget.value)
                setError(false)
              }}
              error={error ? 'Wrong password' : undefined}
              required
              autoFocus
            />
            <Button type={"submit"} fullWidth>
              Unlock
            </Button>
          </Stack>
        </form>
      </Paper>
    </Center>
  )
}
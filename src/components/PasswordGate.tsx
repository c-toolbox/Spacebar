import { type FormEvent, useState } from 'react';
import {
  Button,
  Center,
  Group,
  Paper,
  PasswordInput,
  Stack,
  Text,
  Title
} from '@mantine/core';

import { LockIcon } from '../icons';
import { type Role, storeAuth } from '../lib/api';

interface PasswordGateProps {
  /** Normal password: playback, queue and adding tracks. */
  password: string;
  /** Admin password: additionally unlocks playlist management. */
  adminPassword: string;
  onSuccess: (role: Role) => void;
}

/**
 * Full-screen password gate shown before the player when a password is
 * configured via `VITE_PASSWORD` / `VITE_ADMIN_PASSWORD` in `.env`.
 * The admin password unlocks playlist management on top of the normal
 * features. The unlock (role + password) is kept in sessionStorage, so a
 * refresh within the session doesn't ask again.
 */
export function PasswordGate({ password, adminPassword, onSuccess }: PasswordGateProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (adminPassword !== '' && value === adminPassword) {
      storeAuth('admin', value);
      onSuccess('admin');
      return;
    }
    if (password !== '' && value === password) {
      storeAuth('user', value);
      onSuccess('user');
      return;
    }
    setError(true);
  };

  return (
    <Center h={'100dvh'} p={'md'}>
      <Paper
        shadow={'md'}
        radius={'md'}
        withBorder
        p={'xl'}
        style={{ width: 'min(24rem, 100%)' }}
      >
        <Group justify={'center'}>
          <LockIcon size={40} />
        </Group>
        <Title order={3} ta={'center'}>
          OpenSpace Sound Control
        </Title>
        <Text c={'dimmed'} ta={'center'} size={'sm'}>
          Enter the password to continue
        </Text>
        <form onSubmit={handleSubmit}>
          <Stack>
            <PasswordInput
              placeholder={'Password'}
              value={value}
              onChange={(event) => {
                setValue(event.currentTarget.value);
                setError(false);
              }}
              error={error ? 'Wrong password' : undefined}
              required
              autoFocus
            />
            <Button type={'submit'} fullWidth>
              Unlock
            </Button>
          </Stack>
        </form>
      </Paper>
    </Center>
  );
}

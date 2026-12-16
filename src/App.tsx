import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Group,
  Modal,
  Stack,
  Tabs,
  Text,
  TextInput,
  Tooltip
} from '@mantine/core';

import { PasswordGate } from './components/PasswordGate';
import { PlayerBar } from './components/PlayerBar';
import { QueuePanel } from './components/QueuePanel';
import { SettingsModal } from './components/SettingsModal';
import { TrackGrid } from './components/TrackGrid';
import { VolumeControl } from './components/VolumeControl';
import { type Role, storedRole } from './lib/api';
import { fetchAudioTitle } from './lib/audioMeta';
import { prettify } from './lib/format';
import {
  addAudioTrack,
  addYouTubeTrack,
  createPlaylist,
  deletePlaylist,
  getPlaylistsSnapshot,
  loadCustomPlaylists,
  renamePlaylist,
  resolveYouTubeTitles,
  subscribePlaylists
} from './lib/music';
import { useSettings } from './lib/settings';
import type { Playlist, Track } from './lib/types';
import { fetchYouTubeTitle, parseYouTubeUrl } from './lib/youtube';
import { INITIAL_PLAYER_STATE } from './player/audioEngine';
import { useAudioPlayer, useYouTubePlayer } from './player/usePlayer';
import { AddIcon, AlertIcon, PencilIcon, SettingsIcon, TrashIcon } from './icons';

const AUDIO_URL_PATTERN = /\.(mp3|ogg|oga|flac|wav|m4a|webm|opus)(\?.*)?$/i;
const REQUIRED_PASSWORD = (import.meta.env['VITE_PASSWORD'] as string | undefined) ?? '';
const REQUIRED_ADMIN_PASSWORD =
  (import.meta.env['VITE_ADMIN_PASSWORD'] as string | undefined) ?? '';
const GATE_ENABLED = REQUIRED_PASSWORD !== '' || REQUIRED_ADMIN_PASSWORD !== '';
/** Playlist pre-selected via the URL (?playlist=<id or name>). */
const URL_PLAYLIST_PARAM = new URLSearchParams(window.location.search).get('playlist');

function titleFromAudioUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const segment = url.pathname.split('/').filter(Boolean).at(-1) ?? 'audio';
    const decoded = decodeURIComponent(segment).replace(/\.[^.]+$/, '');
    return prettify(decoded);
  } catch {
    return 'Audio';
  }
}

function MusicApp({ role }: { role: Role }) {
  const playlists = useSyncExternalStore(subscribePlaylists, getPlaylistsSnapshot);
  // The playlist selected by the URL (?playlist=<id or name>) or the first
  // one; a tab click takes over via `userSelectedId`. Deriving the value
  // (instead of syncing it in an effect) also picks up custom playlists as
  // soon as the server load finishes.
  const [userSelectedId, setUserSelectedId] = useState<string | null>(null);
  const selectedPlaylistId =
    userSelectedId ??
    (URL_PLAYLIST_PARAM !== null
      ? (playlists.find(
          (p) =>
            p.id === URL_PLAYLIST_PARAM ||
            p.name.toLowerCase() === URL_PLAYLIST_PARAM.toLowerCase()
        )?.id ?? null)
      : (playlists[0]?.id ?? null));
  const [playerState, setPlayerState] = useState(INITIAL_PLAYER_STATE);
  const [newUrl, setNewUrl] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [queue, setQueue] = useState<Track[]>([]);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const deleteTimerRef = useRef<number | null>(null);
  const { settings, settingsRef, update } = useSettings();
  const isAdmin = role === 'admin';

  const audioEngineRef = useAudioPlayer(setPlayerState);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const ytEngineRef = useYouTubePlayer(setPlayerState, ytContainerRef);
  const historyRef = useRef<Track[]>([]);
  const currentRef = useRef<Track | null>(null);

  // Crossfade: when one engine starts a track, the other one fades out.
  useEffect(() => {
    audioEngineRef.current?.setCrossfadeTarget(() => ytEngineRef.current?.fadeOut());
    ytEngineRef.current?.setCrossfadeTarget(() => audioEngineRef.current?.fadeOut());
  }, [audioEngineRef, ytEngineRef]);

  // Keep the engines in sync with the player settings.
  useEffect(() => {
    audioEngineRef.current?.updateSettings(settings);
    ytEngineRef.current?.updateSettings(settings);
  }, [settings, audioEngineRef, ytEngineRef]);

  useEffect(() => {
    currentRef.current = playerState.current;
  }, [playerState]);

  // Resolve the real titles of the YouTube playlist (once, at startup).
  useEffect(() => {
    resolveYouTubeTitles();
  }, []);

  // Load the custom playlists stored on the server (once, at startup).
  useEffect(() => {
    void loadCustomPlaylists();
  }, []);

  // Clear the pending delete confirmation when the app unmounts.
  useEffect(() => {
    return () => {
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
      }
    };
  }, []);

  const currentPlaylist: Playlist | null =
    playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null;
  const progress =
    playerState.duration > 0 ? playerState.currentTime / playerState.duration : 0;

  /**
   * Starts a track on the engine that owns its kind. The engines ignore a
   * play() for their current track, so with `restartIfSame` a request for
   * the already-current track (e.g. the queue bringing it back around)
   * restarts it from the beginning instead.
   */
  const playTrack = (track: Track, restartIfSame = false) => {
    // The engine that isn't starting the track stands down immediately so it
    // stops reporting player state (prevents the timeline flicker on switch).
    if (track.kind === 'youtube') {
      audioEngineRef.current?.standDown();
      if (restartIfSame && playerState.current?.id === track.id) {
        ytEngineRef.current?.restart();
      } else {
        ytEngineRef.current?.play(track);
      }
    } else {
      ytEngineRef.current?.standDown();
      if (restartIfSame && playerState.current?.id === track.id) {
        audioEngineRef.current?.restart();
      } else {
        audioEngineRef.current?.play(track);
      }
    }
  };

  const handleSelect = (track: Track) => {
    setAddError(null);
    playTrack(track);
  };

  const handleAddToQueue = (track: Track) => {
    if (queue.some((t) => t.id === track.id)) {
      setAddError('Already in the queue');
      return;
    }
    setAddError(null);
    setQueue((prev) => [...prev, track]);
  };

  const handleRemoveFromQueue = (id: string) => {
    setQueue((prev) => prev.filter((t) => t.id !== id));
  };

  const handleMoveInQueue = (index: number, direction: -1 | 1) => {
    setQueue((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const item = next[index];
      if (item === undefined) {
        return prev;
      }
      next[index] = next[target] as Track;
      next[target] = item;
      return next;
    });
  };

  const handleJumpTo = (track: Track) => {
    const { current } = playerState;
    if (current !== null && current.id !== track.id) {
      historyRef.current = [...historyRef.current, current];
    }
    setQueue((prev) => prev.filter((t) => t.id !== track.id));
    playTrack(track, true);
  };

  const handleNext = () => {
    const [head] = queue;
    if (head === undefined) {
      return;
    }
    const { current } = playerState;
    if (current !== null) {
      historyRef.current = [...historyRef.current, current];
    }
    setQueue((prev) => prev.slice(1));
    playTrack(head, true);
  };

  const handlePrev = () => {
    const isYouTube = playerState.current?.kind === 'youtube';
    const engine = isYouTube ? ytEngineRef.current : audioEngineRef.current;
    if (playerState.currentTime > 3) {
      engine?.seek(0);
      return;
    }
    const history = historyRef.current;
    const previous = history[history.length - 1];
    if (previous === undefined) {
      engine?.seek(0);
      return;
    }
    historyRef.current = history.slice(0, -1);
    const { current } = playerState;
    if (current !== null) {
      setQueue((prev) => [current, ...prev]);
    }
    playTrack(previous, true);
  };

  const handlePlayPause = () => {
    const isYouTube = playerState.current?.kind === 'youtube';
    const engine = isYouTube ? ytEngineRef.current : audioEngineRef.current;
    if (playerState.isPlaying) {
      engine?.pause();
    } else if (playerState.current !== null) {
      engine?.resume();
    } else {
      const first = currentPlaylist?.tracks[0];
      if (first !== undefined) {
        playTrack(first);
      }
    }
  };

  const handleStop = () => {
    audioEngineRef.current?.stop();
    ytEngineRef.current?.stop();
    setQueue([]);
    historyRef.current = [];
  };

  const handleVolume = (level: number) => {
    audioEngineRef.current?.setVolume(level);
    ytEngineRef.current?.setVolume(level);
  };

  const handleSeek = (time: number) => {
    if (playerState.current?.kind === 'youtube') {
      ytEngineRef.current?.seek(time);
    } else {
      audioEngineRef.current?.seek(time);
    }
  };

  // Track end: loop (setting) or advance the queue.
  const handleNextRef = useRef<() => void>(() => {});
  useEffect(() => {
    handleNextRef.current = handleNext;
  });
  const handleEndedRef = useRef<() => void>(() => {});
  useEffect(() => {
    handleEndedRef.current = () => {
      if (settingsRef.current.loop) {
        if (currentRef.current?.kind === 'youtube') {
          ytEngineRef.current?.restart();
        } else {
          audioEngineRef.current?.restart();
        }
      } else {
        handleNextRef.current();
      }
    };
  });
  useEffect(() => {
    audioEngineRef.current?.setOnEnded(() => handleEndedRef.current());
    ytEngineRef.current?.setOnEnded(() => handleEndedRef.current());
  }, [audioEngineRef, ytEngineRef]);

  // Live output level for the meter (null → meter hidden, e.g. YouTube or
  // cross-origin audio without Web Audio).
  const getLevel = useCallback((): number | null => {
    const { current } = currentRef;
    if (current === null || current.kind === 'youtube') {
      return null;
    }
    const engine = audioEngineRef.current;
    if (engine === null || !engine.hasMetering()) {
      return null;
    }
    return engine.getLevel();
  }, [audioEngineRef]);

  const handleCreatePlaylist = () => {
    void (async () => {
      const playlist = await createPlaylist();
      if ('error' in playlist) {
        setAddError(playlist.error);
        return;
      }
      setAddError(null);
      setUserSelectedId(playlist.id);
    })();
  };

  const openRename = (playlist: Playlist) => {
    setRenameTarget(playlist.id);
    setRenameName(playlist.name);
    setRenameError(null);
  };

  const commitRename = () => {
    if (renameTarget === null) {
      return;
    }
    void (async () => {
      const result = await renamePlaylist(renameTarget, renameName);
      if (result.error !== undefined) {
        setRenameError(result.error);
        return;
      }
      setRenameError(null);
      setRenameTarget(null);
    })();
  };

  // Two-step delete: the first click arms the button, the second deletes.
  const handleDeleteClick = (id: string) => {
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
      void (async () => {
        const result = await deletePlaylist(id);
        if (result.error !== undefined) {
          setAddError(result.error);
          return;
        }
        // Falling back to null re-derives the selection (first playlist or
        // the URL param).
        setUserSelectedId((current) => (current === id ? null : current));
      })();
      return;
    }
    setConfirmDeleteId(id);
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
    }
    deleteTimerRef.current = window.setTimeout(() => setConfirmDeleteId(null), 3000);
  };

  const handleAdd = async () => {
    const trimmed = newUrl.trim();
    if (trimmed === '' || isAdding) {
      return;
    }
    setAddError(null);
    const target = currentPlaylist;
    if (target === null) {
      setAddError('Create a playlist first');
      return;
    }

    const youtube = parseYouTubeUrl(trimmed);
    if (youtube !== null) {
      setIsAdding(true);
      const title = await fetchYouTubeTitle(youtube.videoId);
      const result = addYouTubeTrack(
        target.id,
        youtube.videoId,
        title,
        youtube.startSeconds
      );
      setIsAdding(false);
      if ('error' in result) {
        setAddError(result.error);
        return;
      }
      playTrack(result);
      setNewUrl('');
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(trimmed);
    } catch {
      setAddError('Not a valid URL');
      return;
    }
    if (!AUDIO_URL_PATTERN.test(parsedUrl.pathname)) {
      setAddError('Not a YouTube or audio file URL');
      return;
    }
    setIsAdding(true);
    // Prefer the embedded metadata title, fall back to the file name.
    const metaTitle = await fetchAudioTitle(trimmed);
    const result = addAudioTrack(
      target.id,
      trimmed,
      metaTitle ?? titleFromAudioUrl(trimmed)
    );
    setIsAdding(false);
    if ('error' in result) {
      setAddError(result.error);
      return;
    }
    playTrack(result);
    setNewUrl('');
  };

  return (
    <Box className={'app'}>
      <Box component={'header'} className={'app-header'}>
        <Group
          gap={'sm'}
          align={'center'}
          wrap={'nowrap'}
          style={{ flex: 1, minWidth: 0 }}
        >
          <Tabs
            value={selectedPlaylistId}
            onChange={(value) => {
              if (value !== null) {
                setUserSelectedId(value);
              }
            }}
            style={{ flex: 1, minWidth: 0 }}
            styles={{ list: { flexWrap: 'nowrap', overflowX: 'auto', maxWidth: '100%' } }}
            aria-label={'Playlists'}
          >
            <Tabs.List>
              {playlists.map((playlist) => (
                // The tab renders as a span (not a button) because the
                // rename/delete controls inside it are buttons, and HTML
                // forbids a <button> nested in a <button>. Enter/Space
                // activation, which a native button would provide for free,
                // is handled in onKeyDown below.
                <Tabs.Tab
                  key={playlist.id}
                  value={playlist.id}
                  component={'span'}
                  onKeyDown={(event) => {
                    // Only react to keys pressed on the tab itself — keys
                    // from the inner action buttons belong to those buttons.
                    if (
                      event.target === event.currentTarget &&
                      (event.key === 'Enter' || event.key === ' ')
                    ) {
                      event.preventDefault();
                      setUserSelectedId(playlist.id);
                    }
                  }}
                >
                  <Group component={'span'} gap={4} wrap={'nowrap'}>
                    <Text component={'span'} size={'sm'} fw={500} truncate>
                      {playlist.name}
                    </Text>
                    {!playlist.builtIn && isAdmin && (
                      <>
                        <ActionIcon
                          variant={'subtle'}
                          size={'xs'}
                          onClick={(event) => {
                            event.stopPropagation();
                            openRename(playlist);
                          }}
                          aria-label={`Rename ${playlist.name}`}
                        >
                          <PencilIcon size={12} />
                        </ActionIcon>
                        <ActionIcon
                          variant={'subtle'}
                          size={'xs'}
                          {...(confirmDeleteId === playlist.id ? { color: 'red' } : {})}
                          onClick={(event) => {
                            event.stopPropagation();
                            handleDeleteClick(playlist.id);
                          }}
                          aria-label={
                            confirmDeleteId === playlist.id
                              ? `Confirm deleting ${playlist.name}`
                              : `Delete ${playlist.name}`
                          }
                        >
                          {confirmDeleteId === playlist.id ? (
                            <AlertIcon size={12} />
                          ) : (
                            <TrashIcon size={12} />
                          )}
                        </ActionIcon>
                      </>
                    )}
                  </Group>
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs>
          {isAdmin && (
            <Tooltip label={'New playlist'}>
              <ActionIcon
                variant={'subtle'}
                size={'sm'}
                onClick={handleCreatePlaylist}
                aria-label={'New playlist'}
              >
                <AddIcon size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
        <Group gap={'sm'} align={'center'} wrap={'nowrap'}>
          <TextInput
            aria-label={'Add track'}
            placeholder={'YouTube URL or direct audio URL'}
            value={newUrl}
            onChange={(event) => setNewUrl(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                void handleAdd();
              }
            }}
            style={{ flex: 1, minWidth: '12rem' }}
          />
          <Button onClick={() => void handleAdd()} loading={isAdding}>
            Add
          </Button>
          <Tooltip label={'Player settings'}>
            <ActionIcon
              variant={'subtle'}
              size={'lg'}
              onClick={() => setSettingsOpen(true)}
              aria-label={'Player settings'}
            >
              <SettingsIcon size={20} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Box>
      <Box component={'main'} className={'app-main'}>
        <Stack gap={'md'}>
          {addError !== null && (
            <Alert
              icon={<AlertIcon size={14} />}
              color={'red'}
              variant={'light'}
              style={{ padding: '0.25rem 0.75rem' }}
            >
              <Text size={'xs'}>{addError}</Text>
            </Alert>
          )}
          <TrackGrid
            tracks={currentPlaylist?.tracks ?? []}
            groups={currentPlaylist?.groups}
            activeId={playerState.current?.id ?? null}
            loadingId={playerState.isLoading ? (playerState.current?.id ?? null) : null}
            progress={progress}
            onSelect={handleSelect}
            onQueue={handleAddToQueue}
          />
          <QueuePanel
            items={queue}
            onJump={handleJumpTo}
            onRemove={handleRemoveFromQueue}
            onMove={handleMoveInQueue}
          />
        </Stack>
      </Box>
      <PlayerBar
        track={playerState.current}
        isPlaying={playerState.isPlaying}
        isLoading={playerState.isLoading}
        error={playerState.error}
        currentTime={playerState.currentTime}
        duration={playerState.duration}
        loop={settings.loop}
        onToggleLoop={() => update({ loop: !settings.loop })}
        onPlayPause={handlePlayPause}
        onNext={handleNext}
        onPrev={handlePrev}
        onStop={handleStop}
        onSeek={handleSeek}
      />
      <Box component={'aside'} className={'app-volume'} aria-label={'Volume control'}>
        <VolumeControl
          volume={playerState.volume}
          onChange={handleVolume}
          getLevel={getLevel}
        />
      </Box>
      <SettingsModal
        opened={settingsOpen}
        settings={settings}
        onChange={update}
        onClose={() => setSettingsOpen(false)}
      />
      <Modal
        opened={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title={'Rename playlist'}
        centered
      >
        <Stack>
          {renameError !== null && (
            <Text size={'xs'} c={'red'}>
              {renameError}
            </Text>
          )}
          <TextInput
            label={'Playlist name'}
            value={renameName}
            onChange={(event) => setRenameName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitRename();
              }
            }}
            autoFocus
          />
          <Group justify={'flex-end'}>
            <Button variant={'default'} onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button onClick={commitRename} disabled={renameName.trim() === ''}>
              Save
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Box className={'youtube-host'} ref={ytContainerRef} aria-hidden />
    </Box>
  );
}

function App() {
  // No passwords configured → full access (admin role), no gate.
  const [role, setRole] = useState<Role | null>(() =>
    GATE_ENABLED ? storedRole() : 'admin'
  );
  const [unlocked, setUnlocked] = useState(() => !GATE_ENABLED || storedRole() !== null);

  if (GATE_ENABLED && !unlocked) {
    return (
      <PasswordGate
        password={REQUIRED_PASSWORD}
        adminPassword={REQUIRED_ADMIN_PASSWORD}
        onSuccess={(nextRole) => {
          setRole(nextRole);
          setUnlocked(true);
        }}
      />
    );
  }
  return <MusicApp role={role ?? 'admin'} />;
}

export default App;

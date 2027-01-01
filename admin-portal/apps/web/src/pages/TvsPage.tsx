import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../auth/context';
import { layoutOf } from '../data/layouts';
import { useQueues, useEstablishmentSite } from '../data/queues';
import { type TvRow, lastSeenText, useScreens, useTvs } from '../data/tvs';
import { LayoutModal } from './LayoutModal';

/** The establishment's TVs: name, online state, last seen, Remove, and the way to add one. */
export function TvsPage({ orgId, managerSite }: { orgId: string; managerSite: string | null }) {
  const { api } = useAuth();
  const tvs = useTvs(orgId, managerSite);
  const queues = useQueues(orgId, managerSite);
  const site = useEstablishmentSite(orgId, managerSite);
  const screens = useScreens(orgId, site.status === 'ready' ? site.siteId : null);
  const [removing, setRemoving] = useState<TvRow | null>(null);
  const [laying, setLaying] = useState<TvRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (tv: TvRow) => {
    setBusy(true);
    setError(null);
    try {
      await api.unpair(tv.uid);
      setRemoving(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove the TV. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack>
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>Your TVs</Title>
        <Button component={Link} to="/pair">
          Add a TV
        </Button>
      </Group>
      {tvs.status === 'loading' && <Loader size="sm" aria-label="Loading your TVs" />}
      {tvs.status === 'error' && (
        <Alert color="red" variant="light">
          Could not load your TVs. Check your connection and reload.
        </Alert>
      )}
      {tvs.status === 'ready' && tvs.rows.length === 0 && (
        <Paper withBorder p="lg">
          <Text c="dimmed">
            No TVs yet. Open the app on a TV that is not set up, then press Add a TV and scan its
            code.
          </Text>
        </Paper>
      )}
      {tvs.status === 'ready' &&
        tvs.rows.map((tv) => (
          <Paper key={tv.uid} withBorder p="md" data-testid="tv-row">
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <div>
                <Group gap="xs">
                  <Text fw={600}>{tv.name}</Text>
                  <Badge color={tv.online ? 'green' : 'gray'} variant="light" tt="none">
                    {tv.online ? 'Online' : 'Offline'}
                  </Badge>
                </Group>
                <Text size="sm" c="dimmed">
                  {lastSeenText(tv.lastSeenMs, tvs.nowMs)}
                </Text>
                {tv.app === 'display' && (
                  <Text size="sm" data-testid="tv-layout">
                    Layout: {layoutOf(screens.get(tv.screenId ?? '')?.template).label}
                  </Text>
                )}
              </div>
              <Group gap="xs" wrap="nowrap">
                {tv.app === 'display' && tv.siteId !== null && (
                  <Button
                    variant="default"
                    size="xs"
                    disabled={queues.status !== 'ready'}
                    aria-label={`Layout of ${tv.name}`}
                    onClick={() => {
                      setLaying(tv);
                    }}
                  >
                    Layout
                  </Button>
                )}
                <Button
                  variant="default"
                  size="xs"
                  onClick={() => {
                    setError(null);
                    setRemoving(tv);
                  }}
                >
                  Remove
                </Button>
              </Group>
            </Group>
          </Paper>
        ))}
      {laying && queues.status === 'ready' && (
        <LayoutModal
          key={laying.uid}
          tv={laying}
          orgId={orgId}
          current={screens.get(laying.screenId ?? '')}
          queues={queues.rows}
          onClose={() => {
            setLaying(null);
          }}
        />
      )}
      <Modal
        opened={removing !== null}
        onClose={() => {
          setRemoving(null);
        }}
        title="Remove this TV?"
      >
        <Stack>
          <Text size="sm">
            {removing?.name} goes back to its pairing screen. You can add it again with a new code.
          </Text>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setRemoving(null);
              }}
            >
              Cancel
            </Button>
            <Button color="red" loading={busy} onClick={() => removing && void remove(removing)}>
              Remove
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

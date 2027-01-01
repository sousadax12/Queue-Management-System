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
import { type Establishment, useEstablishments } from '../data/establishment';
import { layoutOf } from '../data/layouts';
import { useQueues } from '../data/queues';
import { type ScreenLayout, type TvRow, lastSeenText, useScreens, useTvs } from '../data/tvs';
import { EstablishmentSelect } from './EstablishmentSelect';
import { LayoutModal } from './LayoutModal';

/**
 * The account's TVs, grouped by establishment when there are several: name, online state, last
 * seen, Layout, Move, Remove, and the way to add one. `scope` is a manager's establishments.
 */
export function TvsPage({ orgId, scope }: { orgId: string; scope: string[] | null }) {
  const { api } = useAuth();
  const tvs = useTvs(orgId, scope);
  const queues = useQueues(orgId, scope);
  const establishments = useEstablishments(orgId, scope);
  const [removing, setRemoving] = useState<TvRow | null>(null);
  const [moving, setMoving] = useState<TvRow | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [laying, setLaying] = useState<{ tv: TvRow; current: ScreenLayout | undefined } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sites = establishments.status === 'ready' ? establishments.sites : [];
  const several = sites.length > 1;
  const failed = tvs.status === 'error' || establishments.status === 'error';
  const loading = tvs.status === 'loading' || establishments.status === 'loading';

  const act = async (action: () => Promise<void>, done: () => void, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      done();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const siteName = (id: string | null) =>
    sites.find((s) => s.id === id)?.name ?? 'its establishment';
  const others = sites.filter((s) => s.id !== moving?.siteId);

  return (
    <Stack>
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>Your TVs</Title>
        <Button component={Link} to="/pair">
          Add a TV
        </Button>
      </Group>
      {loading && <Loader size="sm" aria-label="Loading your TVs" />}
      {failed && (
        <Alert color="red" variant="light">
          Could not load your TVs. Check your connection and reload.
        </Alert>
      )}
      {tvs.status === 'ready' && establishments.status === 'ready' && tvs.rows.length === 0 && (
        <Paper withBorder p="lg">
          <Text c="dimmed">
            No TVs yet. Open the app on a TV that is not set up, then press Add a TV and scan its
            code.
          </Text>
        </Paper>
      )}
      {tvs.status === 'ready' &&
        establishments.status === 'ready' &&
        tvs.rows.length > 0 &&
        sites.map((site) => (
          <SiteTvs
            key={site.id}
            orgId={orgId}
            site={site}
            heading={several}
            rows={tvs.rows.filter((tv) => tv.siteId === site.id)}
            nowMs={tvs.nowMs}
            canMove={several}
            canLayout={queues.status === 'ready'}
            onLayout={(tv, current) => {
              setLaying({ tv, current });
            }}
            onMove={(tv) => {
              setError(null);
              setTarget(null);
              setMoving(tv);
            }}
            onRemove={(tv) => {
              setError(null);
              setRemoving(tv);
            }}
          />
        ))}
      {laying && queues.status === 'ready' && (
        <LayoutModal
          key={laying.tv.uid}
          tv={laying.tv}
          orgId={orgId}
          current={laying.current}
          queues={queues.rows.filter((q) => q.siteId === laying.tv.siteId)}
          onClose={() => {
            setLaying(null);
          }}
        />
      )}
      <Modal
        opened={moving !== null}
        onClose={() => {
          setMoving(null);
        }}
        title="Move this TV"
      >
        <Stack>
          <Text size="sm">
            {moving?.name} moves from {siteName(moving?.siteId ?? null)} to the establishment you
            choose. It shows that establishment&apos;s main screen, so its own layout is removed.
          </Text>
          <EstablishmentSelect label="Move to" sites={others} value={target} onChange={setTarget} />
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setMoving(null);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={busy}
              disabled={target === null}
              onClick={() => {
                if (moving && target)
                  void act(
                    () => api.moveTv(moving.uid, target),
                    () => {
                      setMoving(null);
                    },
                    'Could not move the TV. Try again.',
                  );
              }}
            >
              Move
            </Button>
          </Group>
        </Stack>
      </Modal>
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
            <Button
              color="red"
              loading={busy}
              onClick={() => {
                if (removing)
                  void act(
                    () => api.unpair(removing.uid),
                    () => {
                      setRemoving(null);
                    },
                    'Could not remove the TV. Try again.',
                  );
              }}
            >
              Remove
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

function SiteTvs({
  orgId,
  site,
  heading,
  rows,
  nowMs,
  canMove,
  canLayout,
  onLayout,
  onMove,
  onRemove,
}: {
  orgId: string;
  site: Establishment;
  /** Named only when the account has several establishments. */
  heading: boolean;
  rows: TvRow[];
  nowMs: number;
  canMove: boolean;
  /** Layout needs the queues, which may load after the TVs. */
  canLayout: boolean;
  onLayout: (tv: TvRow, current: ScreenLayout | undefined) => void;
  onMove: (tv: TvRow) => void;
  onRemove: (tv: TvRow) => void;
}) {
  const screens = useScreens(orgId, site.id);
  if (rows.length === 0 && !heading) return null;
  return (
    <Stack gap="xs" data-testid="establishment-tvs">
      {heading && <Title order={4}>{site.name}</Title>}
      {rows.length === 0 && <Text c="dimmed">No TVs here yet.</Text>}
      {rows.map((tv) => (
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
                {lastSeenText(tv.lastSeenMs, nowMs)}
              </Text>
              {tv.app === 'display' && (
                <Text size="sm" data-testid="tv-layout">
                  Layout: {layoutOf(screens.get(tv.screenId ?? '')?.template).label}
                </Text>
              )}
            </div>
            <Group gap="xs" wrap="nowrap">
              {tv.app === 'display' && (
                <Button
                  variant="default"
                  size="xs"
                  disabled={!canLayout}
                  aria-label={`Layout of ${tv.name}`}
                  onClick={() => {
                    onLayout(tv, screens.get(tv.screenId ?? ''));
                  }}
                >
                  Layout
                </Button>
              )}
              {canMove && (
                <Button
                  variant="default"
                  size="xs"
                  aria-label={`Move ${tv.name}`}
                  onClick={() => {
                    onMove(tv);
                  }}
                >
                  Move
                </Button>
              )}
              <Button
                variant="default"
                size="xs"
                onClick={() => {
                  onRemove(tv);
                }}
              >
                Remove
              </Button>
            </Group>
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}

import {
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { getRouteApi } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../auth/context';
import { useDb } from '../data/context';
import {
  type Establishment,
  MAX_ESTABLISHMENT_NAME,
  renameEstablishment,
  timeZones,
  useEstablishments,
} from '../data/establishment';

const appRoute = getRouteApi('/app');

const failure = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Something went wrong. Try again.';

/** Admins only: the account's establishments, each with its time zone, to add and rename. */
export function EstablishmentsPage() {
  const { claims } = appRoute.useRouteContext();
  // requireAdmin already sent everyone else away.
  return claims.org === null ? null : <Establishments orgId={claims.org} />;
}

function Establishments({ orgId }: { orgId: string }) {
  const { api, state } = useAuth();
  const db = useDb();
  const uid = state.status === 'signedIn' ? state.user.uid : null;
  const list = useEstablishments(orgId, null);
  const sites = list.status === 'ready' ? list.sites : [];

  const [dialog, setDialog] = useState<'add' | Establishment | null>(null);
  const [name, setName] = useState('');
  const [zone, setZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  // V8's list leaves out UTC, which is a browser's zone on some computers.
  const zones = useMemo(() => timeZones(zone), [zone]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (next: 'add' | Establishment) => {
    setError(null);
    setName(next === 'add' ? '' : next.name);
    setDialog(next);
  };

  const save = async () => {
    if (dialog === null || uid === null) return;
    setBusy(true);
    setError(null);
    try {
      if (dialog === 'add') await api.createEstablishment({ name: name.trim(), timeZone: zone });
      else {
        await renameEstablishment(
          db,
          { orgId, siteId: dialog.id, uid },
          name.trim(),
          sites.length === 1,
        );
      }
      setDialog(null);
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack maw={720}>
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>Establishments</Title>
        <Button
          onClick={() => {
            open('add');
          }}
        >
          Add an establishment
        </Button>
      </Group>
      <Text size="sm" c="dimmed">
        Each establishment has its own TVs and queues. Managers are invited to the ones they look
        after.
      </Text>
      {list.status === 'loading' && <Loader size="sm" aria-label="Loading your establishments" />}
      {list.status === 'error' && (
        <Alert color="red" variant="light">
          Could not load your establishments. Check your connection and reload.
        </Alert>
      )}
      {sites.map((site) => (
        <Paper key={site.id} withBorder p="md" data-testid="establishment-row">
          <Group justify="space-between" wrap="nowrap">
            <div>
              <Text fw={600}>{site.name}</Text>
              <Text size="sm" c="dimmed">
                {site.timeZone}
              </Text>
            </div>
            <Button
              variant="default"
              size="xs"
              aria-label={`Rename ${site.name}`}
              onClick={() => {
                open(site);
              }}
            >
              Rename
            </Button>
          </Group>
        </Paper>
      ))}
      <Modal
        opened={dialog !== null}
        onClose={() => {
          setDialog(null);
        }}
        title={dialog === 'add' ? 'Add an establishment' : 'Rename this establishment'}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() !== '') void save();
          }}
        >
          <Stack>
            <TextInput
              label="Name"
              data-autofocus
              value={name}
              maxLength={MAX_ESTABLISHMENT_NAME}
              onChange={(e) => {
                setName(e.currentTarget.value);
              }}
            />
            {dialog === 'add' && (
              <Select
                label="Time zone"
                searchable
                data={zones}
                value={zone}
                allowDeselect={false}
                onChange={(v) => {
                  if (v !== null) setZone(v);
                }}
              />
            )}
            {error && (
              <Alert color="red" variant="light">
                {error}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button
                variant="default"
                onClick={() => {
                  setDialog(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={name.trim() === ''}>
                {dialog === 'add' ? 'Add' : 'Save'}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Stack>
  );
}

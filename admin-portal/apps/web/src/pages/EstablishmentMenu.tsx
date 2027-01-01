import { Alert, Button, Group, Menu, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { ApiError, type Me } from '../api';
import { useAuth } from '../auth/context';
import { isAdmin, scopeOf } from '../auth/guard';
import { useDb } from '../data/context';
import {
  MAX_ESTABLISHMENT_NAME,
  renameEstablishment,
  useEstablishments,
} from '../data/establishment';
import { ROLE_NAMES } from '../data/people';
import { Glyph } from './Glyph';
import type { CustomClaims } from '@qms/contract';

const failure = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Something went wrong. Try again.';

/**
 * The header's name for the establishment in use. Its menu switches to another account the
 * person belongs to, renames the establishment (admins) and leaves it.
 */
export function EstablishmentMenu({ claims }: { claims: CustomClaims & { org: string } }) {
  const auth = useAuth();
  const { api } = auth;
  const db = useDb();
  const navigate = useNavigate();
  const uid = auth.state.status === 'signedIn' ? auth.state.user.uid : null;
  const establishments = useEstablishments(claims.org, scopeOf(claims));
  // Only an account with a single establishment is named by it; with several the header names the
  // account and the Establishments page renames each one.
  const only =
    establishments.status === 'ready' && establishments.sites.length === 1
      ? (establishments.sites[0] ?? null)
      : null;
  const siteId = only?.id ?? null;
  const name = only?.name ?? null;
  const admin = isAdmin(claims);

  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let live = true;
    api.me().then(
      (m) => {
        if (live) setMe(m);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, claims.org, claims.role]);

  const [dialog, setDialog] = useState<'rename' | 'leave' | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const label =
    name ?? me?.memberships.find((m) => m.orgId === claims.org)?.accountName ?? 'Queue Management';
  const others = me?.memberships.filter((m) => m.orgId !== claims.org) ?? [];
  const invites = me?.invites ?? [];

  const switchTo = async (orgId: string) => {
    setSwitchError(null);
    try {
      await api.switchActive(orgId);
      await auth.refresh();
      await navigate({ to: '/' });
    } catch (err) {
      setSwitchError(failure(err));
    }
  };

  const rename = async () => {
    if (siteId === null || uid === null) return;
    setBusy(true);
    setError(null);
    try {
      await renameEstablishment(db, { orgId: claims.org, siteId, uid }, draft.trim(), true);
      setDialog(null);
    } catch {
      setError('Could not rename. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (uid === null) return;
    setBusy(true);
    setError(null);
    try {
      await api.removeMember(uid);
      // The server revoked this sign-in's sessions, so the person signs in again.
      await auth.signOut();
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'last_admin'
          ? `You are the only admin of ${label}, so you cannot leave. Make someone else an admin first.`
          : failure(err),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Menu position="bottom-start" withinPortal>
        <Menu.Target>
          <Button
            variant="subtle"
            color="dark"
            size="compact-md"
            fw={700}
            data-testid="establishment"
            rightSection={<Glyph codePoint={0xf078} />}
          >
            {label}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {others.length > 0 && <Menu.Label>Switch to</Menu.Label>}
          {others.map((m) => (
            <Menu.Item
              key={m.orgId}
              rightSection={
                <Text size="xs" c="dimmed">
                  {ROLE_NAMES[m.role]}
                </Text>
              }
              onClick={() => void switchTo(m.orgId)}
            >
              {m.accountName}
            </Menu.Item>
          ))}
          {others.length > 0 && invites.length > 0 && <Menu.Divider />}
          {invites.length > 0 && <Menu.Label>Invitations</Menu.Label>}
          {invites.map((i) => (
            <Menu.Item
              key={i.id}
              onClick={() => void navigate({ to: '/invite/$id', params: { id: i.id } })}
              rightSection={
                <Text size="xs" c="dimmed">
                  {ROLE_NAMES[i.role]}
                </Text>
              }
            >
              {i.accountName}
            </Menu.Item>
          ))}
          {(others.length > 0 || invites.length > 0) && <Menu.Divider />}
          {admin && siteId !== null && (
            <Menu.Item
              onClick={() => {
                setDraft(name ?? '');
                setError(null);
                setDialog('rename');
              }}
            >
              Rename this establishment
            </Menu.Item>
          )}
          <Menu.Item
            color="red"
            onClick={() => {
              setError(null);
              setDialog('leave');
            }}
          >
            {siteId === null ? 'Leave this account' : 'Leave this establishment'}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {switchError && (
        <Text size="xs" c="red">
          {switchError}
        </Text>
      )}
      <Modal
        opened={dialog === 'rename'}
        onClose={() => {
          setDialog(null);
        }}
        title="Rename this establishment"
      >
        <Stack>
          <TextInput
            label="Name"
            value={draft}
            maxLength={MAX_ESTABLISHMENT_NAME}
            onChange={(e) => {
              setDraft(e.currentTarget.value);
            }}
          />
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
            <Button loading={busy} disabled={draft.trim() === ''} onClick={() => void rename()}>
              Save
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Modal
        opened={dialog === 'leave'}
        onClose={() => {
          setDialog(null);
        }}
        title={`Leave ${label}?`}
      >
        <Stack>
          <Text size="sm">
            You lose access to its TVs and queues, and sign in again afterwards. Someone there can
            invite you back.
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
                setDialog(null);
              }}
            >
              Cancel
            </Button>
            <Button color="red" loading={busy} onClick={() => void leave()}>
              Leave
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

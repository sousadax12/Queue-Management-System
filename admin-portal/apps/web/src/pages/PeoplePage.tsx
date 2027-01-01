import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  MultiSelect,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { getRouteApi } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import { ApiError, type InviteRole } from '../api';
import { useAuth } from '../auth/context';
import { useEstablishments } from '../data/establishment';
import {
  type InviteRow,
  type MemberRow,
  ROLE_NAMES,
  inviteLink,
  siteNames,
  useMembers,
  usePendingInvites,
} from '../data/people';

const appRoute = getRouteApi('/app');

const ROLE_CHOICES = [
  { value: 'orgAdmin', label: 'Admin: TVs, queues and people' },
  { value: 'manager', label: 'Manager: TVs and queues' },
];

const failure = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Something went wrong. Try again.';

/** Admins only: who can manage the establishment, the boxes signed in to it, and invitations waiting. */
export function PeoplePage() {
  const { claims } = appRoute.useRouteContext();
  // requireAdmin already sent everyone else away.
  return claims.org === null ? null : <People orgId={claims.org} />;
}

function People({ orgId }: { orgId: string }) {
  const auth = useAuth();
  const { api } = auth;
  const me = auth.state.status === 'signedIn' ? auth.state.user.uid : null;
  const members = useMembers(orgId);
  const invites = usePendingInvites(orgId);
  const establishments = useEstablishments(orgId, null);
  const sites = useMemo(
    () => (establishments.status === 'ready' ? establishments.sites : []),
    [establishments],
  );
  const names = useMemo(() => new Map(sites.map((s) => [s.id, s.name])), [sites]);
  const several = sites.length > 1;

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [role, setRole] = useState<InviteRole>('manager');
  const [inviteSites, setInviteSites] = useState<string[]>([]);
  const [siteError, setSiteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [notice, setNotice] = useState<{ color: string; text: string } | null>(null);

  const [changing, setChanging] = useState<MemberRow | null>(null);
  const [newRole, setNewRole] = useState<InviteRole>('manager');
  const [newSites, setNewSites] = useState<string[]>([]);
  const [removing, setRemoving] = useState<MemberRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const invite = async () => {
    if (!z.email().safeParse(email.trim()).success) {
      setEmailError('Enter an email address');
      return;
    }
    setEmailError(null);
    // With one establishment the server's default is the only choice; with several the manager's are picked.
    if (role === 'manager' && several && inviteSites.length === 0) {
      setSiteError('Choose the establishments they look after');
      return;
    }
    setSiteError(null);
    setInviting(true);
    setNotice(null);
    try {
      const created = await api.createInvite({
        email: email.trim(),
        role,
        ...(role === 'manager' && several && { siteIds: inviteSites }),
      });
      setNotice({
        color: 'green',
        text: created.renewed
          ? `The invitation for ${email.trim()} was renewed. Its link is below.`
          : `Invitation made for ${email.trim()}. Copy its link below and send it.`,
      });
      setEmail('');
    } catch (err) {
      setNotice({ color: 'red', text: failure(err) });
    } finally {
      setInviting(false);
    }
  };

  const confirm = async (action: () => Promise<void>, close: () => void) => {
    setBusy(true);
    setDialogError(null);
    try {
      await action();
      close();
    } catch (err) {
      setDialogError(failure(err));
    } finally {
      setBusy(false);
    }
  };

  const people =
    members.status === 'ready' ? members.rows.filter((m) => m.role !== 'operator') : [];
  const boxes = members.status === 'ready' ? members.rows.filter((m) => m.role === 'operator') : [];

  return (
    <Stack maw={720}>
      <Title order={2}>People</Title>

      <Paper withBorder p="md">
        <Stack gap="sm">
          <Text fw={600}>Invite someone</Text>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void invite();
            }}
          >
            <Group align="flex-start" wrap="wrap">
              <TextInput
                label="Email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.currentTarget.value);
                }}
                error={emailError}
                style={{ flex: 1, minWidth: 200 }}
              />
              <Select
                label="Role"
                miw={260}
                data={ROLE_CHOICES}
                value={role}
                allowDeselect={false}
                onChange={(v) => {
                  if (v === 'orgAdmin' || v === 'manager') setRole(v);
                }}
              />
              {role === 'manager' && several && (
                <MultiSelect
                  label="Establishments"
                  miw={260}
                  data={sites.map((s) => ({ value: s.id, label: s.name }))}
                  value={inviteSites}
                  error={siteError}
                  onChange={setInviteSites}
                />
              )}
              <Button type="submit" mt={25.5} loading={inviting}>
                Invite
              </Button>
            </Group>
          </form>
          {notice && (
            <Alert color={notice.color} variant="light">
              {notice.text}
            </Alert>
          )}
        </Stack>
      </Paper>

      <Text fw={600}>Members</Text>
      {members.status === 'loading' && <Loader size="sm" aria-label="Loading people" />}
      {members.status === 'error' && (
        <Alert color="red" variant="light">
          Could not load the people. Check your connection and reload.
        </Alert>
      )}
      {people.map((m) => (
        <Paper key={m.uid} withBorder p="md" data-testid="member-row">
          <Group justify="space-between" wrap="nowrap">
            <div>
              <Group gap="xs">
                <Text fw={600}>{m.displayName ?? m.email}</Text>
                <Badge variant="light" tt="none">
                  {ROLE_NAMES[m.role]}
                </Badge>
                {m.role === 'manager' && several && (
                  <Text size="sm" c="dimmed">
                    {siteNames(m.sites, names)}
                  </Text>
                )}
                {m.uid === me && (
                  <Badge variant="outline" color="gray" tt="none">
                    You
                  </Badge>
                )}
              </Group>
              {m.displayName !== null && (
                <Text size="sm" c="dimmed">
                  {m.email}
                </Text>
              )}
            </div>
            {m.uid !== me && (
              <Group gap="xs" wrap="nowrap">
                <Button
                  variant="default"
                  size="xs"
                  aria-label={`Change role of ${m.email}`}
                  onClick={() => {
                    setDialogError(null);
                    // With several establishments a manager's dialog opens on Manager so their
                    // establishments show at once and Save as opened changes nothing.
                    setNewRole(
                      m.role === 'manager' && several
                        ? 'manager'
                        : m.role === 'orgAdmin'
                          ? 'manager'
                          : 'orgAdmin',
                    );
                    setNewSites(m.role === 'manager' ? m.sites : []);
                    setChanging(m);
                  }}
                >
                  Change role
                </Button>
                <Button
                  variant="default"
                  size="xs"
                  aria-label={`Remove ${m.email}`}
                  onClick={() => {
                    setDialogError(null);
                    setRemoving(m);
                  }}
                >
                  Remove
                </Button>
              </Group>
            )}
          </Group>
        </Paper>
      ))}

      {boxes.length > 0 && (
        <>
          <Text fw={600}>Box sign-ins</Text>
          <Text size="sm" c="dimmed">
            Accounts a box is signed in with, such as the operator app. They are not people.
          </Text>
          {boxes.map((m) => (
            <Paper key={m.uid} withBorder p="md" data-testid="box-row">
              <Group justify="space-between" wrap="nowrap">
                <Text fw={600}>{m.email}</Text>
                <Button
                  variant="default"
                  size="xs"
                  aria-label={`Remove ${m.email}`}
                  onClick={() => {
                    setDialogError(null);
                    setRemoving(m);
                  }}
                >
                  Remove
                </Button>
              </Group>
            </Paper>
          ))}
        </>
      )}

      <Text fw={600}>Invitations waiting</Text>
      {invites.status === 'ready' && invites.rows.length === 0 && (
        <Text size="sm" c="dimmed">
          None. An invitation stays open for 14 days.
        </Text>
      )}
      {invites.status === 'error' && (
        <Alert color="red" variant="light">
          Could not load the invitations. Check your connection and reload.
        </Alert>
      )}
      {invites.status === 'ready' &&
        invites.rows.map((i) => (
          <InviteCard key={i.id} invite={i} where={several ? siteNames(i.siteIds, names) : ''} />
        ))}

      <Modal
        opened={changing !== null}
        onClose={() => {
          setChanging(null);
        }}
        title="Change role"
      >
        <Stack>
          <Text size="sm">{changing?.email}</Text>
          <Select
            label="Role"
            data={ROLE_CHOICES}
            value={newRole}
            allowDeselect={false}
            onChange={(v) => {
              if (v === 'orgAdmin' || v === 'manager') setNewRole(v);
            }}
          />
          {newRole === 'manager' && several && (
            <MultiSelect
              label="Establishments"
              data={sites.map((s) => ({ value: s.id, label: s.name }))}
              value={newSites}
              onChange={setNewSites}
            />
          )}
          <Text size="sm" c="dimmed">
            They have to sign in again to use the new role.
          </Text>
          {dialogError && (
            <Alert color="red" variant="light">
              {dialogError}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setChanging(null);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={busy}
              disabled={
                newRole === 'manager' && (sites.length === 0 || (several && newSites.length === 0))
              }
              onClick={() => {
                if (!changing) return;
                const chosen = several ? newSites : sites.map((s) => s.id);
                void confirm(
                  () =>
                    api.changeMember(changing.uid, {
                      role: newRole,
                      ...(newRole === 'manager' && { sites: chosen }),
                    }),
                  () => {
                    setChanging(null);
                  },
                );
              }}
            >
              Save
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={removing !== null}
        onClose={() => {
          setRemoving(null);
        }}
        title={removing?.role === 'operator' ? 'Remove this box sign-in?' : 'Remove this person?'}
      >
        <Stack>
          {removing?.role === 'operator' ? (
            <Text size="sm">
              {removing.email} is a sign-in that boxes use. Boxes still signed in with it stop
              working and have to be signed in again.
            </Text>
          ) : (
            <Text size="sm">
              {removing?.email} loses access to your TVs and queues. A browser they already have
              open can keep showing them for up to an hour.
            </Text>
          )}
          {dialogError && (
            <Alert color="red" variant="light">
              {dialogError}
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
                if (!removing) return;
                void confirm(
                  () => api.removeMember(removing.uid),
                  () => {
                    setRemoving(null);
                  },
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

function InviteCard({ invite, where }: { invite: InviteRow; where: string }) {
  const { api } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = inviteLink(window.location.origin, invite.id);
  const canShare = typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied.');
    } catch {
      setMessage('Could not copy. Select the link and copy it.');
    }
  };
  const share = async () => {
    try {
      await navigator.share({
        title: 'Invitation to manage the queues',
        text: `You are invited as ${ROLE_NAMES[invite.role]}:`,
        url: link,
      });
    } catch {
      // Closing the share sheet rejects; nothing to report.
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await api.cancelInvite(invite.id);
    } catch (err) {
      setMessage(failure(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper withBorder p="md" data-testid="invite-row">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <div>
            <Group gap="xs">
              <Text fw={600}>{invite.email}</Text>
              <Badge variant="light" tt="none">
                {ROLE_NAMES[invite.role]}
              </Badge>
            </Group>
            {where !== '' && (
              <Text size="sm" c="dimmed">
                {where}
              </Text>
            )}
            <Text size="sm" c="dimmed">
              Open until {new Date(invite.expiresAtMs).toLocaleDateString()}
            </Text>
          </div>
        </Group>
        <Text size="xs" c="dimmed" style={{ wordBreak: 'break-all' }}>
          {link}
        </Text>
        <Group gap="xs">
          <Button size="xs" onClick={() => void copy()}>
            Copy link
          </Button>
          {canShare && (
            <Button size="xs" variant="default" onClick={() => void share()}>
              Share
            </Button>
          )}
          <Button size="xs" variant="default" loading={busy} onClick={() => void cancel()}>
            Cancel invitation
          </Button>
        </Group>
        {message && (
          <Text size="sm" c="dimmed">
            {message}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

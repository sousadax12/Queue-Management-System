import { Alert, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../auth/context';
import { ROLE_NAMES } from '../data/people';
import { AuthCard } from './AuthCard';
import { useInviteAnswer } from './useInviteAnswer';

/** A first sign-in with invitations waiting: they are listed beside starting an account of one's own. */
export function InvitationsPage() {
  const auth = useAuth();
  const invites =
    auth.state.status === 'signedIn' && auth.state.access.kind === 'invited'
      ? auth.state.access.invites
      : [];
  const { busy, error, accept, decline } = useInviteAnswer();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const startOwn = async () => {
    setStarting(true);
    setStartError(null);
    try {
      await auth.api.createAccount(true);
      await auth.refresh();
    } catch (err) {
      setStartError(err instanceof ApiError ? err.message : 'Your account could not be set up.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <AuthCard
      title="You have been invited"
      subtitle={auth.state.status === 'signedIn' ? auth.state.user.email : undefined}
    >
      {(error ?? startError) && (
        <Alert color="red" variant="light">
          {error ?? startError}
        </Alert>
      )}
      {invites.map((invite) => (
        <Paper key={invite.id} withBorder p="md" data-testid="invitation">
          <Stack gap="xs">
            <Text>
              Manage <b>{invite.accountName}</b> as {ROLE_NAMES[invite.role]}
            </Text>
            <Group grow>
              <Button
                loading={busy === `accept:${invite.id}`}
                disabled={busy !== null}
                onClick={() => void accept(invite.id)}
              >
                Accept
              </Button>
              <Button
                variant="default"
                loading={busy === `decline:${invite.id}`}
                disabled={busy !== null}
                onClick={() => void decline(invite.id)}
              >
                Decline
              </Button>
            </Group>
          </Stack>
        </Paper>
      ))}
      <Button variant="default" loading={starting} onClick={() => void startOwn()}>
        Start my own account
      </Button>
      <Button variant="subtle" color="gray" onClick={() => void auth.signOut()}>
        Sign out
      </Button>
    </AuthCard>
  );
}

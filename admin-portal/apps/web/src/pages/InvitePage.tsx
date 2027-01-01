import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Anchor,
  Button,
  Divider,
  Loader,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError, type InviteView } from '../api';
import { useAuth } from '../auth/context';
import { authErrorMessage } from '../auth/errors';
import { ROLE_NAMES } from '../data/people';
import { AuthCard } from './AuthCard';
import { useInviteAnswer } from './useInviteAnswer';

const route = getRouteApi('/invite/$id');

const STATUS_TEXT: Record<Exclude<InviteView['status'], 'pending'>, string> = {
  accepted: 'This invitation was already used.',
  declined: 'This invitation was declined.',
  cancelled: 'This invitation was cancelled. Ask for a new one.',
  expired: 'This invitation has expired. Ask for a new one.',
};

const formSchema = z.object({
  email: z.email('Enter the email this invitation is for'),
  password: z.string().min(8, 'Use at least 8 characters'),
});
type FormValues = z.infer<typeof formSchema>;

/** The link an admin shares: who invites you, to what and as what, then the way to answer it. */
export function InvitePage() {
  const { id } = route.useParams();
  const auth = useAuth();
  const [invite, setInvite] = useState<InviteView | 'invalid' | 'failed' | null>(null);

  useEffect(() => {
    let live = true;
    auth.api.describeInvite(id).then(
      (view) => {
        if (live) setInvite(view);
      },
      (err: unknown) => {
        if (live) setInvite(err instanceof ApiError && err.status === 404 ? 'invalid' : 'failed');
      },
    );
    return () => {
      live = false;
    };
  }, [auth.api, id]);

  if (invite === null) {
    return (
      <AuthCard title="Invitation">
        <Loader size="sm" aria-label="Loading the invitation" />
      </AuthCard>
    );
  }
  if (invite === 'invalid' || invite === 'failed') {
    return (
      <AuthCard title="Invitation">
        <Alert color="red" variant="light">
          {invite === 'invalid'
            ? 'This invitation link is not valid. Ask for a new one.'
            : 'Could not load the invitation. Check your connection and reload.'}
        </Alert>
      </AuthCard>
    );
  }

  const where =
    invite.establishments.length > 0 ? invite.establishments.join(', ') : invite.accountName;
  return (
    <AuthCard
      title={`Join ${where}`}
      subtitle={
        <>
          {invite.invitedBy} invited you to manage <b>{where}</b> as{' '}
          <b>{ROLE_NAMES[invite.role]}</b>. The invitation is for {invite.email}.
        </>
      }
    >
      {invite.status !== 'pending' ? (
        <Alert color="yellow" variant="light">
          {STATUS_TEXT[invite.status]}
        </Alert>
      ) : auth.state.status !== 'signedIn' ? (
        <SignInForInvite id={id} />
      ) : auth.state.access.kind === 'unverified' ? (
        <VerifyFirst id={id} />
      ) : (
        <Answer id={id} />
      )}
    </AuthCard>
  );
}

function SignInForInvite({ id }: { id: string }) {
  const auth = useAuth();
  const [mode, setMode] = useState<'create' | 'signIn'>('create');
  const [error, setError] = useState<string | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const run = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(authErrorMessage(err));
    }
  };

  const onSubmit = form.handleSubmit((v) =>
    run(() =>
      mode === 'create'
        ? auth.signUpWithPassword(v.email, v.password, `/invite/${id}`)
        : auth.signInWithPassword(v.email, v.password),
    ),
  );

  return (
    <>
      {(error ?? auth.redirectError) && (
        <Alert color="red" variant="light">
          {error ?? auth.redirectError}
        </Alert>
      )}
      <Text size="sm">Sign in with the address the invitation is for.</Text>
      <Button size="md" onClick={() => void run(() => auth.signInWithGoogle())}>
        Continue with Google
      </Button>
      <Divider label="or use a password" labelPosition="center" />
      <form onSubmit={(e) => void onSubmit(e)} noValidate>
        <Stack gap="sm">
          <TextInput
            label="Email"
            type="email"
            autoComplete="email"
            {...form.register('email')}
            error={errors.email?.message}
          />
          <PasswordInput
            label="Password"
            autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
            {...form.register('password')}
            error={errors.password?.message}
          />
          <Button type="submit" variant="default" loading={isSubmitting}>
            {mode === 'create' ? 'Set a password' : 'Sign in with email'}
          </Button>
        </Stack>
      </form>
      <Anchor
        component="button"
        type="button"
        size="sm"
        onClick={() => {
          setMode(mode === 'create' ? 'signIn' : 'create');
        }}
      >
        {mode === 'create' ? 'I already have a password' : 'I need to set a password'}
      </Anchor>
    </>
  );
}

function VerifyFirst({ id }: { id: string }) {
  const auth = useAuth();
  const email = auth.state.status === 'signedIn' ? auth.state.user.email : null;
  const [message, setMessage] = useState<{ color: string; text: string } | null>(null);

  const act = async (fn: () => Promise<void>, done?: string) => {
    try {
      await fn();
      setMessage(done ? { color: 'blue', text: done } : null);
    } catch (err) {
      setMessage({ color: 'red', text: authErrorMessage(err) });
    }
  };

  return (
    <>
      <Text size="sm">
        We sent a verification link to <b>{email}</b>. Open it, then come back here and press{' '}
        <b>I've verified</b>.
      </Text>
      {message && (
        <Alert color={message.color} variant="light">
          {message.text}
        </Alert>
      )}
      <Button
        onClick={() =>
          void act(() => auth.refresh(), 'Not verified yet. Open the link in the email.')
        }
      >
        I've verified
      </Button>
      <Button
        variant="default"
        onClick={() =>
          void act(() => auth.sendVerificationEmail(`/invite/${id}`), 'Sent a new link.')
        }
      >
        Resend link
      </Button>
      <Button variant="subtle" color="gray" onClick={() => void auth.signOut()}>
        Use another account
      </Button>
    </>
  );
}

function Answer({ id }: { id: string }) {
  const auth = useAuth();
  const { busy, error, accept, decline } = useInviteAnswer();
  const email = auth.state.status === 'signedIn' ? auth.state.user.email : null;
  return (
    <>
      <Text size="sm">
        You are signed in as <b>{email}</b>.
      </Text>
      {error && (
        <Alert color="red" variant="light">
          {error}
        </Alert>
      )}
      <Button
        loading={busy === `accept:${id}`}
        disabled={busy !== null}
        onClick={() => void accept(id)}
      >
        Accept
      </Button>
      <Button
        variant="default"
        loading={busy === `decline:${id}`}
        disabled={busy !== null}
        onClick={() => void decline(id)}
      >
        Decline
      </Button>
      <Button variant="subtle" color="gray" onClick={() => void auth.signOut()}>
        Sign in with another account
      </Button>
    </>
  );
}

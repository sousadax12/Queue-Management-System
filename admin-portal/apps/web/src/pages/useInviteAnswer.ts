import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../auth/context';

/** Accepting or declining an invitation: the server decides, then the token is refreshed to carry the new role. */
export function useInviteAnswer() {
  const { api, refresh } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const answer = async (id: string, kind: 'accept' | 'decline') => {
    setBusy(`${kind}:${id}`);
    setError(null);
    try {
      if (kind === 'accept') await api.acceptInvite(id);
      else await api.declineInvite(id);
      await refresh();
      await navigate({ to: '/' });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return {
    busy,
    error,
    accept: (id: string) => answer(id, 'accept'),
    decline: (id: string) => answer(id, 'decline'),
  };
}

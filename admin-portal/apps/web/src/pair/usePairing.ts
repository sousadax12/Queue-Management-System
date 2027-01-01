import { parsePairingQr } from '@qms/contract';
import { useRef, useState } from 'react';
import { ApiError, type PairedTv } from '../api';
import { useAuth } from '../auth/context';

export type PairingState =
  | { status: 'idle' }
  | { status: 'pairing' }
  | { status: 'paired'; tv: PairedTv }
  | { status: 'failed'; message: string };

/**
 * Pairs the TV behind a scanned link, a typed code or a bare code, one attempt at a time, into
 * the establishment named (or the server's default when there is only one).
 */
export function usePairing() {
  const { api } = useAuth();
  const [state, setState] = useState<PairingState>({ status: 'idle' });
  const inFlight = useRef(false);

  const pair = async (text: string, siteId?: string) => {
    if (inFlight.current) return;
    // The TV shows its code split 3+3, so a typed code may hold a space.
    const code = parsePairingQr(text.replace(/\s+/g, ''));
    if (code === null) {
      setState({
        status: 'failed',
        message: 'That is not a TV code. A code has 6 letters and numbers, like K7M 3QX.',
      });
      return;
    }
    inFlight.current = true;
    setState({ status: 'pairing' });
    try {
      setState({ status: 'paired', tv: await api.pair(code, siteId) });
    } catch (err) {
      setState({
        status: 'failed',
        message: err instanceof ApiError ? err.message : 'Could not add the TV. Try again.',
      });
    } finally {
      inFlight.current = false;
    }
  };

  return {
    state,
    pair,
    reset: () => {
      setState({ status: 'idle' });
    },
  };
}

import { parsePairingQr } from '@qms/contract';
import { Alert, Button, Code, Loader, Stack, Text, Title } from '@mantine/core';
import { Link, getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { readAccountName } from '../data/tvs';
import { useDb } from '../data/context';
import { usePairing } from '../pair/usePairing';
import { establishmentName, useEstablishmentPick } from './EstablishmentSelect';
import { PairedNotice } from './PairedNotice';

const route = getRouteApi('/app/pair/$code');

/** The page a TV's QR code opens from a phone's own camera: confirm, then pair. */
export function PairConfirmPage() {
  const code = parsePairingQr(route.useParams().code);
  const { claims } = getRouteApi('/app').useRouteContext();
  const db = useDb();
  const { state, pair } = usePairing();
  const { list, siteId, picker } = useEstablishmentPick();
  const [account, setAccount] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (claims.org === null) return;
    void readAccountName(db, claims.org).then(setAccount, () => {
      setAccount(null);
    });
  }, [db, claims.org]);

  if (state.status === 'paired') {
    return <PairedNotice tv={state.tv} establishment={establishmentName(list, state.tv.siteId)} />;
  }
  if (code === null) {
    return (
      <Stack maw={480}>
        <Title order={2}>Not a TV code</Title>
        <Alert color="red" variant="light">
          This link does not hold a TV code. Scan the code on the TV again.
        </Alert>
        <Button component={Link} to="/pair">
          Scan a TV
        </Button>
      </Stack>
    );
  }

  return (
    <Stack maw={480}>
      <Title order={2}>
        {account === undefined ? 'Add this TV?' : `Add this TV to ${account ?? 'your account'}?`}
      </Title>
      <Text size="sm" c="dimmed">
        The TV shows this code:
      </Text>
      <Code fz="xl" ta="center" py="sm">
        {code.slice(0, 3)} {code.slice(3)}
      </Code>
      {list.status === 'loading' && <Loader size="sm" aria-label="Loading your establishments" />}
      {list.status === 'error' && (
        <Alert color="red" variant="light">
          Could not load your establishments. Check your connection and reload.
        </Alert>
      )}
      {picker}
      {state.status === 'failed' && (
        <Alert color="red" variant="light">
          {state.message}
        </Alert>
      )}
      <Button
        size="md"
        loading={state.status === 'pairing'}
        disabled={list.status !== 'ready'}
        onClick={() => void pair(code, siteId)}
      >
        Add this TV
      </Button>
      <Button component={Link} to="/" variant="default">
        Cancel
      </Button>
    </Stack>
  );
}

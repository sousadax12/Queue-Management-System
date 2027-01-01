import { Alert, Button, Stack, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import type { PairedTv } from '../api';

export function PairedNotice({
  tv,
  establishment = null,
  onAddAnother,
}: {
  tv: PairedTv;
  /** Named when the account has several, so the person sees where the TV went. */
  establishment?: string | null;
  onAddAnother?: () => void;
}) {
  return (
    <Stack maw={480}>
      <Title order={2}>TV added</Title>
      <Alert color="green" variant="light">
        {tv.name} is now in {establishment ?? 'your account'}. It leaves its code screen in a few
        seconds.
      </Alert>
      <Button component={Link} to="/">
        Back to your TVs
      </Button>
      {onAddAnother && (
        <Button variant="default" onClick={onAddAnother}>
          Add another TV
        </Button>
      )}
    </Stack>
  );
}

import { Alert, Button, Loader, Stack, Text, TextInput, Title } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Scanner } from '../pair/Scanner';
import { usePairing } from '../pair/usePairing';
import { PairedNotice } from './PairedNotice';

type Mode = 'scan' | 'type';

/** Add a TV: point the camera at its code, or type the code. The camera lives on this route only. */
export function PairPage() {
  const { state, pair, reset } = usePairing();
  const [mode, setMode] = useState<Mode>('scan');
  const [notice, setNotice] = useState<string | null>(null);
  const [typed, setTyped] = useState('');

  if (state.status === 'paired') {
    return <PairedNotice tv={state.tv} onAddAnother={reset} />;
  }

  const showTyping = () => {
    reset();
    setMode('type');
  };

  return (
    <Stack maw={480}>
      <Title order={2}>Add a TV</Title>
      {/* The camera stays on the TV's code, so a refused scan stops the scanner until the person
          presses Scan again; a fresh scanner would send the same code again at once. */}
      {mode === 'scan' && state.status === 'failed' && <Button onClick={reset}>Scan again</Button>}
      {mode === 'scan' && state.status === 'idle' && (
        <>
          <Text size="sm" c="dimmed">
            Point the camera at the code on the TV.
          </Text>
          <Scanner
            onText={(text) => void pair(text)}
            onUnavailable={(reason) => {
              setNotice(
                reason === 'denied'
                  ? 'The camera is off for this site. Type the code instead.'
                  : 'No camera is available. Type the code instead.',
              );
              setMode('type');
            }}
          />
        </>
      )}
      {mode === 'scan' && state.status !== 'pairing' && (
        <Button variant="default" onClick={showTyping}>
          Type it instead
        </Button>
      )}
      {state.status === 'pairing' && (
        <Alert variant="light" color="blue" icon={<Loader size="xs" />}>
          Adding your TV…
        </Alert>
      )}
      {mode === 'type' && state.status !== 'pairing' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void pair(typed);
          }}
        >
          <Stack>
            {notice && (
              <Alert color="yellow" variant="light">
                {notice}
              </Alert>
            )}
            <Text size="sm" c="dimmed">
              Type the 6-character code the TV shows.
            </Text>
            <TextInput
              label="TV code"
              value={typed}
              onChange={(e) => {
                setTyped(e.currentTarget.value.toUpperCase());
              }}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              size="lg"
              styles={{
                input: {
                  letterSpacing: '0.2em',
                  fontFamily: 'var(--mantine-font-family-monospace)',
                },
              }}
              placeholder="K7M 3QX"
            />
            <Button type="submit" size="md">
              Add this TV
            </Button>
            <Button
              variant="default"
              onClick={() => {
                reset();
                setNotice(null);
                setMode('scan');
              }}
            >
              Scan instead
            </Button>
          </Stack>
        </form>
      )}
      {state.status === 'failed' && (
        <Alert color="red" variant="light">
          {state.message}
        </Alert>
      )}
      <Button component={Link} to="/" variant="subtle">
        Back to your TVs
      </Button>
    </Stack>
  );
}

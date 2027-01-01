import '@fortawesome/fontawesome-free/css/fontawesome.min.css';
import '@fortawesome/fontawesome-free/css/solid.min.css';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
  Checkbox,
  ColorInput,
  Group,
  Loader,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { getRouteApi } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useAuth } from '../auth/context';
import { isCustomer } from '../auth/guard';
import { useDb } from '../data/context';
import {
  MAX_QUEUE_NAME,
  NEW_QUEUE_FORM,
  QUEUE_ICONS,
  QUEUE_SWATCHES,
  type QueueForm,
  type QueueRow,
  argbToHex,
  contrastText,
  createQueue,
  deleteQueue,
  formOf,
  nameTaken,
  resetQueue,
  updateQueue,
  useQueues,
  useStarterSite,
} from '../data/queues';

function Glyph({ codePoint, color }: { codePoint: number; color?: string }) {
  return (
    <span
      aria-hidden
      style={{
        fontFamily: '"Font Awesome 7 Free"',
        fontWeight: 900,
        fontStyle: 'normal',
        ...(color && { color }),
      }}
    >
      {String.fromCodePoint(codePoint)}
    </span>
  );
}

/** The operator TV's queue tile: icon and name over the number, on the queue's colours. */
function QueueTile({
  name,
  icon,
  background,
  foreground,
  number,
}: {
  name: string;
  icon: number;
  background: string;
  foreground: string;
  number: number;
}) {
  return (
    <div
      style={{
        background,
        color: foreground,
        borderRadius: 8,
        padding: 12,
        textAlign: 'center',
        fontWeight: 700,
      }}
    >
      <div style={{ fontSize: 20, overflowWrap: 'anywhere' }}>
        <Glyph codePoint={icon} /> {name || 'Queue name'}
      </div>
      <div style={{ fontSize: 40, lineHeight: 1.2 }}>{number}</div>
    </div>
  );
}

const appRoute = getRouteApi('/app');

/** The account's queues: the TVs list them in this order and show their icon, name and number. */
export function QueuesPage() {
  const { claims } = appRoute.useRouteContext();
  // requireCustomer already sent everyone else away.
  return isCustomer(claims) ? <Queues orgId={claims.org} /> : null;
}

function Queues({ orgId }: { orgId: string }) {
  const queues = useQueues(orgId);
  const siteId = useStarterSite(orgId);
  const db = useDb();
  const [editing, setEditing] = useState<QueueRow | 'new' | null>(null);
  const [deleting, setDeleting] = useState<QueueRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch {
      setError(failure);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const rows = queues.status === 'ready' ? queues.rows : [];
  return (
    <Stack>
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>Queues</Title>
        {siteId && (
          <Button
            onClick={() => {
              setError(null);
              setEditing('new');
            }}
          >
            Add a queue
          </Button>
        )}
      </Group>
      {(queues.status === 'loading' || siteId === undefined) && (
        <Loader size="sm" aria-label="Loading your queues" />
      )}
      {queues.status === 'error' && (
        <Alert color="red" variant="light">
          Could not load your queues. Check your connection and reload.
        </Alert>
      )}
      {siteId === null && (
        <Alert color="red" variant="light">
          Your account has no site to put queues in yet. Contact support.
        </Alert>
      )}
      {error && editing === null && deleting === null && (
        <Alert color="red" variant="light">
          {error}
        </Alert>
      )}
      {queues.status === 'ready' && siteId && rows.length === 0 && (
        <Paper withBorder p="lg">
          <Stack align="flex-start">
            <Text c="dimmed">No queues yet. TVs show the queues you add here.</Text>
            <Button
              onClick={() => {
                setEditing('new');
              }}
            >
              Add a queue
            </Button>
          </Stack>
        </Paper>
      )}
      {rows.map((q) => (
        <Paper key={q.id} withBorder p="md" data-testid="queue-row">
          <Group justify="space-between" align="center" wrap="wrap">
            <Group wrap="nowrap">
              <div
                style={{
                  background: argbToHex(q.backgroundColor),
                  color: argbToHex(q.foregroundColor),
                  width: 44,
                  height: 44,
                  borderRadius: 8,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 20,
                }}
              >
                <Glyph codePoint={q.icon} />
              </div>
              <div>
                <Text fw={600}>{q.name}</Text>
                <Text size="sm" c="dimmed">
                  {q.sound ? 'Sound on' : 'Sound off'} · Number {q.number}
                </Text>
              </div>
            </Group>
            <Group gap="xs">
              <Button
                variant="default"
                size="xs"
                onClick={() => {
                  setError(null);
                  setEditing(q);
                }}
              >
                Edit
              </Button>
              <Button
                variant="default"
                size="xs"
                disabled={busy || q.number === 0}
                aria-label={`Reset ${q.name} to 0`}
                onClick={() => void run(() => resetQueue(db, q.id), 'Could not reset the queue.')}
              >
                Reset to 0
              </Button>
              <Button
                variant="default"
                size="xs"
                color="red"
                aria-label={`Delete ${q.name}`}
                onClick={() => {
                  setError(null);
                  setDeleting(q);
                }}
              >
                Delete
              </Button>
            </Group>
          </Group>
        </Paper>
      ))}
      {editing !== null && siteId && (
        <QueueModal
          key={editing === 'new' ? 'new' : editing.id}
          orgId={orgId}
          siteId={siteId}
          editing={editing === 'new' ? null : editing}
          rows={rows}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
      <Modal
        opened={deleting !== null}
        onClose={() => {
          setDeleting(null);
        }}
        title="Delete this queue?"
      >
        <Stack>
          <Text size="sm">
            {deleting?.name} disappears from your TVs. An operator TV using it goes back to choosing
            a queue.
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
                setDeleting(null);
              }}
            >
              Cancel
            </Button>
            <Button
              color="red"
              loading={busy}
              onClick={() =>
                deleting &&
                void run(() => deleteQueue(db, deleting.id), 'Could not delete the queue.').then(
                  (ok) => {
                    if (ok) setDeleting(null);
                  },
                )
              }
            >
              Delete
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

interface FormValues extends QueueForm {
  customText: boolean;
}

function QueueModal({
  orgId,
  siteId,
  editing,
  rows,
  onClose,
}: {
  orgId: string;
  siteId: string;
  editing: QueueRow | null;
  rows: QueueRow[];
  onClose: () => void;
}) {
  const db = useDb();
  const { state } = useAuth();
  const phone = useMediaQuery('(max-width: 48em)');
  const [error, setError] = useState<string | null>(null);
  const initial = editing ? formOf(editing) : NEW_QUEUE_FORM;
  const schema = useMemo(
    () =>
      z.object({
        name: z
          .string()
          .trim()
          .min(1, 'Enter a name')
          .max(MAX_QUEUE_NAME, `Use ${MAX_QUEUE_NAME} characters or fewer`)
          .refine(
            (n) => !nameTaken(n, rows, editing?.id),
            'You already have a queue with this name',
          ),
        icon: z.number(),
        backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a colour'),
        foregroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a colour'),
        sound: z.boolean(),
        customText: z.boolean(),
      }),
    [rows, editing],
  );
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...initial,
      customText: initial.foregroundColor !== contrastText(initial.backgroundColor),
    },
  });
  const { errors, isSubmitting } = form.formState;
  const [name, icon, background, foreground, customText] = useWatch({
    control: form.control,
    name: ['name', 'icon', 'backgroundColor', 'foregroundColor', 'customText'],
  });
  const icons = QUEUE_ICONS.includes(icon as (typeof QUEUE_ICONS)[number])
    ? [...QUEUE_ICONS]
    : [icon, ...QUEUE_ICONS];
  const textHex = customText ? foreground : contrastText(background);

  const submit = form.handleSubmit(async (v) => {
    if (state.status !== 'signedIn') return;
    const values: QueueForm = {
      name: v.name,
      icon: v.icon,
      backgroundColor: v.backgroundColor,
      foregroundColor: v.customText ? v.foregroundColor : contrastText(v.backgroundColor),
      sound: v.sound,
    };
    setError(null);
    try {
      if (editing) await updateQueue(db, state.user.uid, editing, values);
      else await createQueue(db, { orgId, siteId, uid: state.user.uid }, values);
      onClose();
    } catch {
      setError('Could not save the queue. Try again.');
    }
  });

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      title={editing ? 'Edit queue' : 'Add a queue'}
    >
      <form
        onSubmit={(e) => {
          void submit(e);
        }}
        noValidate
      >
        <Stack>
          <TextInput
            label="Name"
            data-autofocus
            error={errors.name?.message}
            {...form.register('name')}
          />
          <div>
            <Text size="sm" fw={500} mb={4}>
              Icon
            </Text>
            <Controller
              control={form.control}
              name="icon"
              render={({ field }) => (
                <SimpleGrid cols={8} spacing={4}>
                  {icons.map((cp) => (
                    <UnstyledButton
                      key={cp}
                      aria-label={`Icon ${cp.toString(16)}`}
                      aria-pressed={field.value === cp}
                      onClick={() => {
                        field.onChange(cp);
                      }}
                      style={{
                        height: 36,
                        display: 'grid',
                        placeItems: 'center',
                        borderRadius: 6,
                        border: `2px solid ${field.value === cp ? '#2D5B9F' : 'transparent'}`,
                      }}
                    >
                      <Glyph codePoint={cp} />
                    </UnstyledButton>
                  ))}
                </SimpleGrid>
              )}
            />
          </div>
          <Controller
            control={form.control}
            name="backgroundColor"
            render={({ field }) => (
              <ColorInput
                label="Background"
                format="hex"
                swatches={[...QUEUE_SWATCHES]}
                swatchesPerRow={8}
                error={errors.backgroundColor?.message}
                value={field.value}
                onChange={(v) => {
                  field.onChange(v.toUpperCase());
                }}
              />
            )}
          />
          <Checkbox label="Choose the text colour" {...form.register('customText')} />
          {customText && (
            <Controller
              control={form.control}
              name="foregroundColor"
              render={({ field }) => (
                <ColorInput
                  label="Text colour"
                  format="hex"
                  swatches={['#FFFFFF', '#000000']}
                  error={errors.foregroundColor?.message}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v.toUpperCase());
                  }}
                />
              )}
            />
          )}
          <Controller
            control={form.control}
            name="sound"
            render={({ field }) => (
              <Switch
                label="Sound"
                checked={field.value}
                onChange={(e) => {
                  field.onChange(e.currentTarget.checked);
                }}
              />
            )}
          />
          <QueueTile
            name={name.trim()}
            icon={icon}
            background={background}
            foreground={textHex}
            number={editing?.number ?? 0}
          />
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editing ? 'Save' : 'Add queue'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

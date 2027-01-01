import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Button,
  ColorInput,
  ColorSwatch,
  Group,
  Loader,
  Modal,
  Paper,
  SegmentedControl,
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
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useAuth } from '../auth/context';
import { managesTvs, scopeOf } from '../auth/guard';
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
} from '../data/queues';
import { type Establishment, useEstablishments } from '../data/establishment';
import { VIDEO_LABELS, checkVideoLink } from '../data/video';
import { EstablishmentSelect } from './EstablishmentSelect';
import { Glyph } from './Glyph';
import { IconPicker } from './IconPicker';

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
  // requireTvManager already sent everyone else away.
  return managesTvs(claims) ? <Queues orgId={claims.org} scope={scopeOf(claims)} /> : null;
}

function Queues({ orgId, scope }: { orgId: string; scope: string[] | null }) {
  const queues = useQueues(orgId, scope);
  const establishments = useEstablishments(orgId, scope);
  const db = useDb();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<QueueRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = queues.status === 'ready' ? queues.rows : [];
  // The live row, so the form's "Now at" follows a TV moving the number.
  const editingRow = editing && editing !== 'new' ? rows.find((q) => q.id === editing) : undefined;
  const sites = establishments.status === 'ready' ? establishments.sites : [];
  const several = sites.length > 1;

  const remove = async (queue: QueueRow) => {
    setBusy(true);
    setError(null);
    try {
      await deleteQueue(db, queue.id);
      setDeleting(null);
    } catch {
      setError('Could not delete the queue.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack>
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>Queues</Title>
        {sites.length > 0 && (
          <Button
            onClick={() => {
              setEditing('new');
            }}
          >
            Add a queue
          </Button>
        )}
      </Group>
      {(queues.status === 'loading' || establishments.status === 'loading') && (
        <Loader size="sm" aria-label="Loading your queues" />
      )}
      {(queues.status === 'error' || establishments.status === 'error') && (
        <Alert color="red" variant="light">
          Could not load your queues. Check your connection and reload.
        </Alert>
      )}
      {establishments.status === 'ready' && sites.length === 0 && (
        <Alert color="red" variant="light">
          Your account has no establishment to put queues in yet. Contact support.
        </Alert>
      )}
      {queues.status === 'ready' && sites.length > 0 && rows.length === 0 && (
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
      {sites.map((site) => (
        <SiteQueues
          key={site.id}
          heading={several ? site.name : null}
          rows={rows.filter((q) => q.siteId === site.id)}
          onEdit={setEditing}
        />
      ))}
      {editing !== null && sites.length > 0 && (editing === 'new' || editingRow) && (
        <QueueModal
          key={editing}
          orgId={orgId}
          sites={sites}
          editing={editingRow ?? null}
          rows={rows}
          onClose={() => {
            setEditing(null);
          }}
          onDelete={(queue) => {
            setEditing(null);
            setError(null);
            setDeleting(queue);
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
            <Button color="red" loading={busy} onClick={() => deleting && void remove(deleting)}>
              Delete
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

/** One establishment's queues; its name heads them only when the account has several. */
function SiteQueues({
  heading,
  rows,
  onEdit,
}: {
  heading: string | null;
  rows: QueueRow[];
  onEdit: (id: string) => void;
}) {
  if (heading === null && rows.length === 0) return null;
  return (
    <Stack gap="xs" data-testid="establishment-queues">
      {heading !== null && <Title order={4}>{heading}</Title>}
      {heading !== null && rows.length === 0 && <Text c="dimmed">No queues here yet.</Text>}
      {rows.map((q) => (
        <Paper key={q.id} withBorder p="md" data-testid="queue-row">
          <Group justify="space-between" align="center" wrap="nowrap">
            <Group wrap="nowrap" style={{ minWidth: 0 }}>
              <div
                style={{
                  background: argbToHex(q.backgroundColor),
                  color: argbToHex(q.foregroundColor),
                  width: 44,
                  height: 44,
                  flex: 'none',
                  borderRadius: 8,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 20,
                }}
              >
                <Glyph codePoint={q.icon} />
              </div>
              <div style={{ minWidth: 0 }}>
                <Group gap="xs" wrap="nowrap">
                  <Text fw={600} truncate>
                    {q.name}
                  </Text>
                  {q.videoURL.trim() !== '' && (
                    <span role="img" aria-label="Has a video" title="Has a video">
                      <Glyph codePoint={0xf03d} />
                    </span>
                  )}
                </Group>
                <Text size="sm" c="dimmed">
                  {q.sound ? 'Sound on' : 'Sound off'}
                </Text>
              </div>
            </Group>
            <Group wrap="nowrap" gap="md">
              <Text fw={700} size="xl" aria-label={`Number ${q.number}`} data-testid="queue-number">
                {q.number}
              </Text>
              <Button
                variant="default"
                size="xs"
                aria-label={`Edit ${q.name}`}
                onClick={() => {
                  onEdit(q.id);
                }}
              >
                Edit
              </Button>
            </Group>
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}

interface FormValues extends Omit<QueueForm, 'foregroundColor'> {
  /** `null` follows the background: white or black, whichever reads better. */
  foregroundColor: string | null;
}

const TEXT_COLOURS = [
  { label: 'White', value: '#FFFFFF' },
  { label: 'Black', value: '#000000' },
];

function QueueModal({
  orgId,
  sites,
  editing: live,
  rows,
  onClose,
  onDelete,
}: {
  orgId: string;
  sites: Establishment[];
  /** The queue's live row: only its number is read after the form opens. */
  editing: QueueRow | null;
  rows: QueueRow[];
  onClose: () => void;
  onDelete: (queue: QueueRow) => void;
}) {
  const db = useDb();
  // The row as opened, so Save writes only what this person changed, not another admin's edit.
  const [editing] = useState(live);
  const { state } = useAuth();
  const phone = useMediaQuery('(max-width: 48em)');
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [otherLabel, setOtherLabel] = useState<string | null>(null);
  // A queue stays in its establishment; a new one goes where the person picks.
  const [siteId, setSiteId] = useState(editing?.siteId ?? sites[0]?.id ?? '');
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
            (n) =>
              !nameTaken(
                n,
                rows.filter((q) => q.siteId === siteId),
                editing?.id,
              ),
            'You already have a queue with this name',
          ),
        icon: z.number(),
        backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a colour'),
        foregroundColor: z.string().nullable(),
        sound: z.boolean(),
        // A link saved before this form (say an http:// one) does not block other edits.
        videoURL: z.string().superRefine((v, ctx) => {
          if (v.trim() === (editing?.videoURL ?? '').trim()) return;
          const check = checkVideoLink(v);
          if (!check.ok) ctx.addIssue({ code: 'custom', message: check.reason });
        }),
        videoSound: z.boolean(),
      }),
    [rows, editing, siteId],
  );
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...initial,
      foregroundColor:
        initial.foregroundColor === contrastText(initial.backgroundColor)
          ? null
          : initial.foregroundColor,
    },
  });
  const { errors, isSubmitting } = form.formState;
  // The name's uniqueness depends on the establishment, so picking another re-checks it.
  useEffect(() => {
    if (form.getValues('name') !== '') void form.trigger('name');
  }, [siteId, form]);
  const [name, icon, background, foreground, videoURL] = useWatch({
    control: form.control,
    name: ['name', 'icon', 'backgroundColor', 'foregroundColor', 'videoURL'],
  });
  const videoCheck = checkVideoLink(videoURL);
  const videoLabel =
    videoCheck.ok && videoCheck.kind !== 'none' ? VIDEO_LABELS[videoCheck.kind] : null;
  const textHex = foreground ?? contrastText(background);
  // An icon outside the suggested 24 stays in the row, so a queue keeps one the form no longer lists.
  const pickable = QUEUE_ICONS.some((i) => i.codePoint === icon)
    ? QUEUE_ICONS
    : [{ codePoint: icon, name: otherLabel ?? 'Current icon' }, ...QUEUE_ICONS];

  const submit = form.handleSubmit(async (v) => {
    if (state.status !== 'signedIn') return;
    const values: QueueForm = {
      name: v.name,
      icon: v.icon,
      backgroundColor: v.backgroundColor,
      foregroundColor: v.foregroundColor ?? contrastText(v.backgroundColor),
      sound: v.sound,
      videoURL: v.videoURL,
      videoSound: v.videoSound,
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

  const reset = async (queue: QueueRow) => {
    setResetting(true);
    setError(null);
    try {
      await resetQueue(db, queue.id);
    } catch {
      setError('Could not reset the queue.');
    } finally {
      setResetting(false);
    }
  };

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
          {sites.length > 1 && !editing && (
            <EstablishmentSelect sites={sites} value={siteId} onChange={setSiteId} />
          )}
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
                  {pickable.map((i) => (
                    <UnstyledButton
                      key={i.codePoint}
                      aria-label={i.name}
                      title={i.name}
                      aria-pressed={field.value === i.codePoint}
                      onClick={() => {
                        field.onChange(i.codePoint);
                      }}
                      style={{
                        height: 36,
                        display: 'grid',
                        placeItems: 'center',
                        borderRadius: 6,
                        border: `2px solid ${field.value === i.codePoint ? '#2D5B9F' : 'transparent'}`,
                      }}
                    >
                      <Glyph codePoint={i.codePoint} />
                    </UnstyledButton>
                  ))}
                </SimpleGrid>
              )}
            />
            <Button
              variant="subtle"
              size="compact-sm"
              mt={4}
              onClick={() => {
                setPicking(true);
              }}
            >
              More icons
            </Button>
          </div>
          <Controller
            control={form.control}
            name="backgroundColor"
            render={({ field }) => (
              <div>
                <Text size="sm" fw={500} mb={4}>
                  Background
                </Text>
                <Group gap="xs" mb="xs">
                  {QUEUE_SWATCHES.map(({ hex, name }) => (
                    <ColorSwatch
                      key={hex}
                      component="button"
                      type="button"
                      color={hex}
                      aria-label={name}
                      title={name}
                      aria-pressed={field.value.toUpperCase() === hex}
                      onClick={() => {
                        field.onChange(hex);
                      }}
                      style={{
                        cursor: 'pointer',
                        outline: field.value.toUpperCase() === hex ? '2px solid #2D5B9F' : 'none',
                        outlineOffset: 2,
                      }}
                    />
                  ))}
                </Group>
                <ColorInput
                  label="Custom colour"
                  format="hex"
                  error={errors.backgroundColor?.message}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v.toUpperCase());
                  }}
                />
              </div>
            )}
          />
          <div>
            <Text size="sm" fw={500} mb={4}>
              Text
            </Text>
            <Controller
              control={form.control}
              name="foregroundColor"
              render={({ field }) => (
                <SegmentedControl
                  data={TEXT_COLOURS}
                  value={field.value ?? contrastText(background)}
                  onChange={field.onChange}
                />
              )}
            />
          </div>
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
            number={live?.number ?? 0}
          />
          {editing && (
            <Group justify="space-between">
              <Text size="sm">Now at {live?.number ?? 0}</Text>
              <Button
                variant="default"
                size="xs"
                loading={resetting}
                disabled={live?.number === 0}
                onClick={() => void reset(editing)}
              >
                Reset to 0
              </Button>
            </Group>
          )}
          <div>
            <Text size="sm" fw={500} mb={4}>
              Video
            </Text>
            <TextInput
              aria-label="Video link"
              placeholder="https://www.youtube.com/watch?v=..."
              description={videoLabel ?? 'Leave empty for no video.'}
              inputWrapperOrder={['label', 'input', 'description', 'error']}
              error={errors.videoURL?.message}
              {...form.register('videoURL')}
            />
            {videoURL.trim() !== '' && (
              <Controller
                control={form.control}
                name="videoSound"
                render={({ field }) => (
                  <Switch
                    mt="xs"
                    label="Video sound"
                    description="Video files and YouTube play their sound when on. A TV plays YouTube muted until its app is updated."
                    checked={field.value}
                    onChange={(e) => {
                      field.onChange(e.currentTarget.checked);
                    }}
                  />
                )}
              />
            )}
            <Text size="xs" c="dimmed" mt="xs">
              Use videos you own or may show in public. YouTube needs the internet and can show ads.
            </Text>
          </div>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <Group justify={editing ? 'space-between' : 'flex-end'}>
            {editing && (
              <Button
                variant="light"
                color="red"
                onClick={() => {
                  onDelete(editing);
                }}
              >
                Delete
              </Button>
            )}
            <Group>
              <Button variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting}>
                {editing ? 'Save' : 'Add queue'}
              </Button>
            </Group>
          </Group>
        </Stack>
      </form>
      {picking && (
        <IconPicker
          selected={icon}
          onPick={(i) => {
            form.setValue('icon', i.codePoint, { shouldDirty: true });
            setOtherLabel(i.label);
            setPicking(false);
          }}
          onClose={() => {
            setPicking(false);
          }}
        />
      )}
    </Modal>
  );
}

import type { TemplateId } from '@qms/contract';
import {
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { Link, useNavigate } from '@tanstack/react-router';
import { type MouseEvent, useState } from 'react';
import { useAuth } from '../auth/context';
import { useDb } from '../data/context';
import { LAYOUTS, type Layout, layoutOf, layoutsFor, spotlightOf } from '../data/layouts';
import type { QueueRow } from '../data/queues';
import { type ScreenLayout, type TvRow, saveTvLayout } from '../data/tvs';
import { VIDEO_LABELS, checkVideoLink } from '../data/video';
import { LayoutPreview } from './LayoutPreview';

export const OLDER_APP_NOTE = 'Shows new layouts after it updates itself, within six hours';

/** A TV's layout: the layouts its app draws, each sketched with the account's queues. */
export function LayoutModal({
  tv,
  orgId,
  current,
  queues,
  onClose,
}: {
  tv: TvRow;
  orgId: string;
  current: ScreenLayout | undefined;
  queues: readonly QueueRow[];
  onClose: () => void;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const { state } = useAuth();
  const phone = useMediaQuery('(max-width: 48em)');
  const offered = layoutsFor(tv.appVersionCode);
  const [template, setTemplate] = useState<TemplateId>(
    offered.find((l) => l.id === current?.template)?.id ?? offered[0]?.id ?? 'queues_only',
  );
  const [featuredId, setFeaturedId] = useState<string | null>(current?.featuredQueueId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const spotlight = spotlightOf(queues, featuredId);
  const layout = layoutOf(template);
  const video = spotlight ? checkVideoLink(spotlight.videoURL) : null;
  const playable = video?.ok === true && video.kind !== 'none' ? video.kind : null;
  const uid = state.status === 'signedIn' ? state.user.uid : null;

  const savedSpotlight = spotlightOf(queues, current?.featuredQueueId ?? null)?.id;
  const changed =
    template !== current?.template || (layout.featured && spotlight?.id !== savedSpotlight);

  const hasLink = video?.ok === false || playable !== null;
  const queuesLabel = changed
    ? hasLink
      ? 'Save and change it on Queues'
      : 'Save and set it on Queues'
    : hasLink
      ? 'Change it on Queues'
      : 'Set it on Queues';

  const save = async (then?: () => void) => {
    if (uid === null || tv.siteId === null) return;
    setBusy(true);
    setError(null);
    try {
      await saveTvLayout(
        db,
        { orgId, uid },
        { uid: tv.uid, name: tv.name, siteId: tv.siteId },
        { template, featuredQueueId: layout.featured ? (spotlight?.id ?? null) : null },
      );
      onClose();
      then?.();
    } catch {
      setError('Could not save the layout. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened onClose={onClose} title={`Layout of ${tv.name}`} fullScreen={phone} size="lg">
      <Stack>
        {offered.length === 0 ? (
          <Text size="sm">{OLDER_APP_NOTE}.</Text>
        ) : (
          <>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              {offered.map((l: Layout) => (
                <UnstyledButton
                  key={l.id}
                  aria-label={l.label}
                  aria-pressed={template === l.id}
                  onClick={() => {
                    setTemplate(l.id);
                  }}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    border: `2px solid ${template === l.id ? '#2D5B9F' : '#dee2e6'}`,
                  }}
                >
                  <LayoutPreview template={l.id} queues={queues} spotlight={spotlight} />
                  <Text fw={600} mt={4}>
                    {l.label}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {l.blurb}
                  </Text>
                </UnstyledButton>
              ))}
            </SimpleGrid>
            {layout.featured && (
              <Select
                label="Spotlight queue"
                allowDeselect={false}
                data={queues.map((q) => ({ value: q.id, label: q.name }))}
                value={spotlight?.id ?? null}
                onChange={setFeaturedId}
                comboboxProps={{ withinPortal: true }}
              />
            )}
            {layout.video && spotlight && (
              <Text size="sm" data-testid="layout-video-note">
                {video?.ok === false ? (
                  <>
                    {spotlight.name}&apos;s saved link does not play on TVs. {video.reason}
                  </>
                ) : playable ? (
                  <>
                    {spotlight.name}&apos;s video plays: {VIDEO_LABELS[playable].replace(/\.$/, '')}
                    .
                  </>
                ) : (
                  <>
                    {spotlight.name} has no video link, so its number shows large in the video area.
                  </>
                )}{' '}
                <Anchor
                  component={Link}
                  to="/queues"
                  onClick={(e: MouseEvent) => {
                    // A pick not yet saved would be lost with the window: save it, then go.
                    if (!changed) {
                      onClose();
                      return;
                    }
                    e.preventDefault();
                    void save(() => void navigate({ to: '/queues' }));
                  }}
                >
                  {queuesLabel}
                </Anchor>
              </Text>
            )}
            {offered.length < LAYOUTS.length && (
              <Text size="xs" c="dimmed">
                {OLDER_APP_NOTE}.
              </Text>
            )}
          </>
        )}
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={offered.length === 0 || queues.length === 0}
            onClick={() => void save()}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

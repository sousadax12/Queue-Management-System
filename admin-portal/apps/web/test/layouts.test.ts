/**
 * QUMS-35 (layout picker): a TV's Layout button offers the layouts its app draws and writes the
 * TV's own screen as the contract's screen doc.
 */
import { screenSchema } from '@qms/contract';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYOUTS, layoutsFor, screenDoc, spotlightOf, tvScreenId } from '../src/data/layouts';

describe('layoutsFor', () => {
  // Source: android-tv/contract/templates.json, minVersionCode 1013 for every queue layout.
  it('offers nothing to an older app or one that has not reported its version', () => {
    expect(layoutsFor(1012)).toEqual([]);
    expect(layoutsFor(21)).toEqual([]);
    expect(layoutsFor(null)).toEqual([]);
  });

  it('offers the five queue layouts from 1013', () => {
    expect(layoutsFor(1013).map((l) => l.id)).toEqual([
      'queues_only',
      'queues_board',
      'featured_side',
      'featured_top',
      'single_queue',
    ]);
    expect(layoutsFor(2000)).toHaveLength(5);
  });

  // Piece 3 of the queue videos plan offers these; it deletes this list and the test then holds both lists equal.
  const drawnButNotYetOffered = ['queues_video', 'featured_video', 'video_strip'];

  it('is the list the TV app draws, as android-tv/contract/templates.json has it, less the video layouts not yet offered', () => {
    const file = JSON.parse(
      readFileSync(join(__dirname, '../../../../android-tv/contract/templates.json'), 'utf8'),
    ) as { id: string; minVersionCode: number }[];
    expect(LAYOUTS.map(({ id, minVersionCode }) => ({ id, minVersionCode }))).toEqual(
      file
        .filter(({ id }) => !drawnButNotYetOffered.includes(id))
        .map(({ id, minVersionCode }) => ({ id, minVersionCode })),
    );
  });
});

describe('screenDoc', () => {
  const base = { orgId: 'org1', tvName: 'Lobby TV', uid: 'admin1' };

  it('is a screen the contract parses, with the spotlight queue on a featured layout', () => {
    const doc = screenDoc({ ...base, template: 'featured_side', featuredQueueId: 'q2' });
    expect(doc).toMatchObject({
      orgId: 'org1',
      name: 'Lobby TV',
      template: 'featured_side',
      zones: { queues: { chime: true, featuredQueueId: 'q2' } },
      maxVideoHeight: 1080,
      safeAreaPercent: 5,
      updatedBy: 'admin1',
    });
    expect(doc.updatedAt).toBeDefined();
    expect(() =>
      screenSchema.parse({ ...doc, updatedAt: { __sentinel: 'serverTimestamp' } }),
    ).not.toThrow();
  });

  it('leaves the spotlight out of a layout that has none', () => {
    const doc = screenDoc({ ...base, template: 'queues_board', featuredQueueId: 'q2' });
    expect(doc.zones).toEqual({ queues: { chime: true } });
  });
});

describe('spotlightOf', () => {
  const queues = [{ id: 'a' }, { id: 'b' }];
  it('is the chosen queue, else the first by name when unset or deleted', () => {
    expect(spotlightOf(queues, 'b')).toEqual({ id: 'b' });
    expect(spotlightOf(queues, null)).toEqual({ id: 'a' });
    expect(spotlightOf(queues, 'gone')).toEqual({ id: 'a' });
    expect(spotlightOf<{ id: string }>([], null)).toBeUndefined();
  });
});

describe('tvScreenId', () => {
  it('is scr_ plus the device uid', () => {
    expect(tvScreenId('abc')).toBe('scr_abc');
  });
});

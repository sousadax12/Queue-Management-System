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
  });

  // Source: queue videos plan, piece 3: a TV is offered the video layouts once its app draws them (1014).
  it('adds the three video layouts from 1014', () => {
    expect(layoutsFor(1013).some((l) => l.video)).toBe(false);
    expect(layoutsFor(1014).map((l) => l.id)).toEqual([
      'queues_only',
      'queues_board',
      'featured_side',
      'featured_top',
      'single_queue',
      'queues_video',
      'featured_video',
      'video_strip',
    ]);
    expect(layoutsFor(2000)).toHaveLength(8);
  });

  it('is the list the TV app draws, as android-tv/contract/templates.json has it', () => {
    const file = JSON.parse(
      readFileSync(join(__dirname, '../../../../android-tv/contract/templates.json'), 'utf8'),
    ) as { id: string; minVersionCode: number }[];
    expect(LAYOUTS.map(({ id, minVersionCode }) => ({ id, minVersionCode }))).toEqual(
      file.map(({ id, minVersionCode }) => ({ id, minVersionCode })),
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

  it('writes no new field for a video layout: the template and the spotlight queue', () => {
    const doc = screenDoc({ ...base, template: 'queues_video', featuredQueueId: 'q2' });
    expect(doc).toMatchObject({
      template: 'queues_video',
      zones: { queues: { chime: true, featuredQueueId: 'q2' } },
    });
    expect(Object.keys(doc).sort()).toEqual([
      'maxVideoHeight',
      'name',
      'orgId',
      'safeAreaPercent',
      'template',
      'updatedAt',
      'updatedBy',
      'zones',
    ]);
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

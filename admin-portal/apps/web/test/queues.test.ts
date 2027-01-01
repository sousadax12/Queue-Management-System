/**
 * The Queues page writes the contract's queue doc (QUMS-30): colours as unsigned ARGB, the
 * TVs' order for the list, and names unique within an establishment.
 */
import { queueSchema } from '@qms/contract';
import { describe, expect, it } from 'vitest';
import {
  NEW_QUEUE_FORM,
  type QueueRow,
  contrastText,
  formFields,
  formOf,
  nameTaken,
  sortQueues,
  toQueueRow,
} from '../src/data/queues';

const row = (id: string, name: string, siteId = 'site_1'): QueueRow =>
  toQueueRow(id, {
    siteId,
    name,
    icon: 0xf007,
    backgroundColor: 4281162655,
    number: 3,
    soundVolume: 0,
  });

describe('formFields', () => {
  it('writes the default blue as unsigned ARGB and a trimmed name', () => {
    const fields = formFields({ ...NEW_QUEUE_FORM, name: '  Pharmacy ', sound: false });
    expect(fields).toEqual({
      name: 'Pharmacy',
      icon: 0xf007,
      backgroundColor: 4281162655,
      foregroundColor: 4294967295,
      soundVolume: 0,
      videoURL: '',
      videoVolume: 0,
    });
  });

  it('makes a doc the contract accepts, with a colour above Int.MAX as a Long', () => {
    const doc = {
      orgId: 'org_1',
      siteId: 'site_1',
      number: 0,
      velocity: 60,
      ...formFields({ ...NEW_QUEUE_FORM, name: 'Desk', foregroundColor: '#FFFFFF' }),
    };
    expect(queueSchema.safeParse(doc).success).toBe(true);
    expect(doc.foregroundColor).toBeGreaterThan(0x7fffffff);
  });
});

describe('the video fields', () => {
  it('writes a shorts link as a watch link and the sound switch as videoVolume 1', () => {
    const fields = formFields({
      ...NEW_QUEUE_FORM,
      name: 'Desk',
      videoURL: ' https://www.youtube.com/shorts/dQw4w9WgXcQ ',
      videoSound: true,
    });
    expect(fields.videoURL).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(fields.videoVolume).toBe(1);
    expect(
      queueSchema.safeParse({ orgId: 'o', siteId: 's', number: 0, velocity: 60, ...fields })
        .success,
    ).toBe(true);
  });

  it('reads a queue saved by hand back into the form', () => {
    const r = toQueueRow('q1', { name: 'A', videoURL: 'https://x.test/a.mp4', videoVolume: 1 });
    expect(formOf(r)).toMatchObject({ videoURL: 'https://x.test/a.mp4', videoSound: true });
  });
});

describe('contrastText', () => {
  it.each([
    ['#2D5B9F', '#FFFFFF'],
    ['#343A40', '#FFFFFF'],
    ['#FAB005', '#000000'],
    ['#FFFFFF', '#000000'],
  ])('%s takes %s text', (background, text) => {
    expect(contrastText(background)).toBe(text);
  });
});

describe('a queue read back', () => {
  it('fills the form with the colours it was saved with', () => {
    expect(formOf(row('q1', 'Desk'))).toEqual({
      name: 'Desk',
      icon: 0xf007,
      backgroundColor: '#2D5B9F',
      foregroundColor: '#FFFFFF',
      sound: false,
      videoURL: '',
      videoSound: false,
    });
  });

  it('keeps a legacy queue without a text colour on white', () => {
    expect(toQueueRow('q1', { name: 'Old' }).foregroundColor).toBe(0xffffffff);
  });
});

describe('sortQueues', () => {
  it('orders like the TVs: plain string order, then id', () => {
    const sorted = sortQueues([
      row('b', 'queue 2'),
      row('a', 'Zed'),
      row('d', 'Ärzte'),
      row('c', 'Zed'),
    ]);
    expect(sorted.map((q) => `${q.name}/${q.id}`)).toEqual([
      'Zed/a',
      'Zed/c',
      'queue 2/b',
      'Ärzte/d',
    ]);
  });
});

// Source: task goal, "queue names are unique per establishment".
describe('nameTaken', () => {
  const rows = [row('q1', 'Queue 1'), row('q2', 'Pharmacy')];
  it('only sees the queues of the establishment it is given', () => {
    const all = [...rows, row('q3', 'Lab', 'site_2')];
    const inSite = (siteId: string) => all.filter((q) => q.siteId === siteId);
    expect(nameTaken('Lab', inSite('site_1'))).toBe(false);
    expect(nameTaken('Lab', inSite('site_2'))).toBe(true);
  });
  it('ignores case and spaces, but not the queue being edited', () => {
    expect(nameTaken(' pharmacy ', rows)).toBe(true);
    expect(nameTaken('Pharmacy', rows, 'q2')).toBe(false);
    expect(nameTaken('Lab', rows)).toBe(false);
  });
});

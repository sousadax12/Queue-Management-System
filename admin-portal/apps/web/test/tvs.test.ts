/**
 * Your TVs shows each box's name, online state and last seen. The contract says a box reports
 * every heartbeatSec and is offline after 2.5 missed beats (deviceInfoSchema).
 */
import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { lastSeenText, toTvRow } from '../src/data/tvs';

const NOW = Date.UTC(2026, 11, 31, 12, 0, 0);
const ago = (sec: number) => Timestamp.fromMillis(NOW - sec * 1000);

describe('toTvRow', () => {
  it('is online within 2.5 heartbeats of the last report', () => {
    const data = { name: 'Lobby TV', info: { heartbeatSec: 600 }, lastSeenAt: ago(1499) };
    expect(toTvRow('tv1', data, NOW)).toEqual({
      uid: 'tv1',
      name: 'Lobby TV',
      online: true,
      lastSeenMs: NOW - 1499_000,
      app: 'display',
      appVersionCode: null,
      siteId: null,
      screenId: null,
    });
  });

  it('is offline after that, using the box’s own interval', () => {
    expect(toTvRow('tv1', { info: { heartbeatSec: 600 }, lastSeenAt: ago(1501) }, NOW).online).toBe(
      false,
    );
    expect(toTvRow('tv2', { info: { heartbeatSec: 60 }, lastSeenAt: ago(151) }, NOW).online).toBe(
      false,
    );
  });

  it('names an unnamed box TV and treats a box that never reported as offline', () => {
    expect(toTvRow('tv3', {}, NOW)).toEqual({
      uid: 'tv3',
      name: 'TV',
      online: false,
      lastSeenMs: null,
      app: 'display',
      appVersionCode: null,
      siteId: null,
      screenId: null,
    });
  });

  // Source: task goal, a layout only for display TVs (info.app display or absent) of a known version.
  it('reads the app, its version, the site and the screen the box reports', () => {
    const data = {
      info: { app: 'operator', appVersionCode: 1013 },
      siteId: 'site1',
      screenId: 'scr_tv1',
    };
    expect(toTvRow('tv1', data, NOW)).toMatchObject({
      app: 'operator',
      appVersionCode: 1013,
      siteId: 'site1',
      screenId: 'scr_tv1',
    });
    expect(toTvRow('tv2', { info: { app: 'display' } }, NOW).app).toBe('display');
  });
});

describe('lastSeenText', () => {
  it.each([
    [null, 'Not seen yet'],
    [NOW - 20_000, 'Seen just now'],
    [NOW - 5 * 60_000, 'Seen 5 min ago'],
    [NOW - 3 * 3_600_000, 'Seen 3 h ago'],
    [NOW - 4 * 86_400_000, 'Seen 4 days ago'],
  ])('%s reads %s', (seen, text) => {
    expect(lastSeenText(seen, NOW)).toBe(text);
  });
});

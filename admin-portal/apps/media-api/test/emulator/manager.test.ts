import { beforeEach, describe, expect, it } from 'vitest';
import {
  addSite,
  auth,
  call,
  clearEmulators,
  joined,
  person,
  readDoc,
  seedBox,
  signedUp,
  testApp,
} from './helpers.js';

beforeEach(clearEmulators);

// Source: task goal, "Pair and unpair also for a Manager of the target site".
describe('a manager pairs and unpairs TVs of their own sites', () => {
  async function setup() {
    const t = testApp();
    const admin = await signedUp(t.app, await person('owner@santos.test'));
    await addSite(admin.orgId, 'site_second', admin.siteId);
    const manager = await joined(t.app, admin, await person('m@santos.test'), {
      role: 'manager',
      siteIds: [admin.siteId],
    });
    return { ...t, admin, manager };
  }
  const pair = (
    app: Awaited<ReturnType<typeof setup>>['app'],
    token: string,
    code: string,
    siteId?: string,
  ) => call(app, 'POST', '/api/pair', { token, body: { code, ...(siteId ? { siteId } : {}) } });

  it('pairs into their only site without naming it', async () => {
    const { app, clock, admin, manager } = await setup();
    await seedBox(clock, { uid: 'box1', code: 'K7M3QX' });
    const r = await pair(app, manager, 'K7M3QX');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ orgId: admin.orgId, siteId: admin.siteId });
    expect(await readDoc('devices/box1')).toMatchObject({
      orgId: admin.orgId,
      siteId: admin.siteId,
    });
  });

  it('is refused a site that is not theirs, and the box stays unclaimed', async () => {
    const { app, clock, manager } = await setup();
    await seedBox(clock, { uid: 'box1', code: 'K7M3QX' });
    const r = await pair(app, manager, 'K7M3QX', 'site_second');
    expect(r.status).toBe(403);
    expect(r.json?.error).toBe('not_site_manager');
    expect((await readDoc('devices/box1'))?.orgId).toBeUndefined();
  });

  it('an admin can name any site of the account', async () => {
    const { app, clock, admin } = await setup();
    await seedBox(clock, { uid: 'box1', code: 'K7M3QX' });
    const r = await pair(app, admin.token, 'K7M3QX', 'site_second');
    expect(r.json).toMatchObject({ siteId: 'site_second' });
  });

  it('nobody pairs into a site of another account', async () => {
    const { app, clock, admin } = await setup();
    const other = await signedUp(app, await person('other@x.test'));
    await seedBox(clock, { uid: 'box1', code: 'K7M3QX' });
    const r = await pair(app, admin.token, 'K7M3QX', other.siteId);
    expect(r.status).toBe(404);
    expect(r.json?.error).toBe('site_not_found');
    expect((await readDoc('devices/box1'))?.orgId).toBeUndefined();
  });

  it('unpairs a box of their site, not a box of another site of the account', async () => {
    const { app, clock, admin, manager } = await setup();
    await seedBox(clock, { uid: 'mine', code: 'K7M3QX' });
    await seedBox(clock, { uid: 'theirs', code: 'H8N4RY' });
    await pair(app, manager, 'K7M3QX');
    await pair(app, admin.token, 'H8N4RY', 'site_second');
    const denied = await call(app, 'DELETE', '/api/devices/theirs', { token: manager });
    expect(denied.status).toBe(403);
    expect((await readDoc('devices/theirs'))?.siteId).toBe('site_second');
    expect((await call(app, 'DELETE', '/api/devices/mine', { token: manager })).status).toBe(204);
    expect((await readDoc('devices/mine'))?.orgId).toBeNull();
  });

  it('an operator of the account cannot pair or unpair', async () => {
    const { app, clock, admin } = await setup();
    const op = await person('op@santos.test');
    await joined(app, admin, op, { role: 'manager' });

    await auth.setCustomUserClaims(op.uid, {
      role: 'operator',
      org: admin.orgId,
      sites: [admin.siteId],
    });
    await seedBox(clock, { uid: 'box1', code: 'K7M3QX' });
    const r = await pair(app, await op.token(), 'K7M3QX');
    expect(r.status).toBe(403);
    expect(r.json?.error).toBe('not_staff');
    expect(
      (await call(app, 'DELETE', '/api/devices/box1', { token: await op.token() })).status,
    ).toBe(403);
  });

  // Source: task goal, "Invites pick establishments for a Manager"; "/api/pair takes siteId, checks the caller manages it".
  it('a manager of two sites must name which one, and pairs into either', async () => {
    const { app, clock, admin } = await setup();
    const both = await joined(app, admin, await person('two@santos.test'), {
      role: 'manager',
      siteIds: [admin.siteId, 'site_second'],
    });
    await seedBox(clock, { uid: 'box1', code: 'K7M3QX' });
    const unnamed = await pair(app, both, 'K7M3QX');
    expect(unnamed.status).toBe(400);
    expect(unnamed.json?.error).toBe('site_required');
    expect((await pair(app, both, 'K7M3QX', 'site_second')).json).toMatchObject({
      siteId: 'site_second',
    });
  });

  // Source: task goal, "keeps the account's TV limit" across establishments.
  it('the account’s TV limit counts boxes in every establishment', async () => {
    const { app, clock, admin } = await setup();
    const sites = [admin.siteId, 'site_second', admin.siteId, 'site_second'];
    const codes = ['K7M3QX', 'H8N4RY', 'P9T2WZ', 'C5D6EF'];
    const results: number[] = [];
    for (const [i, code] of codes.entries()) {
      await seedBox(clock, { uid: `box${i}`, code });
      results.push((await pair(app, admin.token, code, sites[i])).status);
    }
    expect(results).toEqual([200, 200, 200, 403]);
  });
});

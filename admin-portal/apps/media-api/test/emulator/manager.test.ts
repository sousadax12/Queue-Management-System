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
    expect(r.status).toBeGreaterThanOrEqual(400);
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
});

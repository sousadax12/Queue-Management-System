import { beforeEach, describe, expect, it } from 'vitest';
import {
  addSite,
  call,
  clearEmulators,
  db,
  joined,
  person,
  readDoc,
  seedBox,
  signedUp,
  testApp,
} from './helpers.js';

beforeEach(clearEmulators);

// Source: task goal, "a TV moves between establishments (its own layout screen goes, and it shows the new one's default screen)".
describe('POST /api/devices/{uid}/move', () => {
  async function setup() {
    const t = testApp();
    const admin = await signedUp(t.app, await person('owner@santos.test'));
    const secondScreen = await addSite(admin.orgId, 'site_second', admin.siteId);
    await seedBox(t.clock, { uid: 'box1', code: 'K7M3QX' });
    await call(t.app, 'POST', '/api/pair', { token: admin.token, body: { code: 'K7M3QX' } });
    return { ...t, admin, secondScreen };
  }
  const move = (
    app: Awaited<ReturnType<typeof setup>>['app'],
    token: string,
    siteId: string,
    uid = 'box1',
  ) => call(app, 'POST', `/api/devices/${uid}/move`, { token, body: { siteId } });

  it('puts the box in the other establishment on its default screen and drops its own screen', async () => {
    const { app, admin, secondScreen } = await setup();
    await db
      .doc(`sites/${admin.siteId}/screens/scr_box1`)
      .set({ orgId: admin.orgId, name: 'Lobby', template: 'featured_side' });
    await db.doc('devices/box1').update({ screenId: 'scr_box1', name: 'Lobby TV' });
    const r = await move(app, admin.token, 'site_second');
    expect(r.status).toBe(200);
    expect(await readDoc('devices/box1')).toMatchObject({
      orgId: admin.orgId,
      siteId: 'site_second',
      screenId: secondScreen,
      name: 'Lobby TV',
    });
    expect(await readDoc(`sites/${admin.siteId}/screens/scr_box1`)).toBeNull();
  });

  it('refuses another account’s establishment and a move to where the box already is', async () => {
    const { app, admin } = await setup();
    const other = await signedUp(app, await person('other@x.test'));
    const foreign = await move(app, admin.token, other.siteId);
    expect(foreign.status).toBe(404);
    expect(foreign.json?.error).toBe('site_not_found');
    const same = await move(app, admin.token, admin.siteId);
    expect(same.status).toBe(400);
    expect((await readDoc('devices/box1'))?.siteId).toBe(admin.siteId);
  });

  it('is not open to another account, and a missing box is not found', async () => {
    const { app, admin } = await setup();
    const other = await signedUp(app, await person('other@x.test'));
    expect((await move(app, other.token, other.siteId)).status).toBe(404);
    expect((await move(app, admin.token, 'site_second', 'ghost')).status).toBe(404);
  });

  it('a manager moves boxes only between their own establishments', async () => {
    const { app, admin } = await setup();
    await addSite(admin.orgId, 'site_third', admin.siteId);
    const manager = await joined(app, admin, await person('m@santos.test'), {
      role: 'manager',
      siteIds: [admin.siteId, 'site_second'],
    });
    const out = await move(app, manager, 'site_third');
    expect(out.status).toBe(403);
    expect(out.json?.error).toBe('not_site_manager');
    expect((await move(app, manager, 'site_second')).status).toBe(200);
    // The box is now in site_second, still theirs; site_third is not.
    expect((await readDoc('devices/box1'))?.siteId).toBe('site_second');
    await db.doc('devices/box1').update({ siteId: 'site_third' });
    expect((await move(app, manager, 'site_second')).status).toBe(403);
  });
});

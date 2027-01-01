import { deviceSchema } from '@qms/contract';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
  anonymousToken,
  call,
  clearEmulators,
  db,
  person,
  readDoc,
  seedBox,
  signedUp,
  testApp,
} from './helpers.js';

beforeEach(clearEmulators);

// Source: task goal, DELETE /api/devices/{uid}.
describe('DELETE /api/devices/{uid}', () => {
  async function setup() {
    const t = testApp();
    const a = await signedUp(t.app, await person('a@x.test'));
    const b = await signedUp(t.app, await person('b@x.test'));
    await seedBox(t.clock, { uid: 'aBox', code: 'K7M3QX', app: 'operator' });
    await call(t.app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } });
    return { ...t, a, b };
  }

  it('sends a box of the caller’s org back to its pairing state', async () => {
    const { app, a } = await setup();
    expect((await readDoc('devices/aBox'))?.operatorBox).toBe(true);
    expect((await readDoc('devices/aBox'))?.accountName).toBeDefined();
    const r = await call(app, 'DELETE', '/api/devices/aBox', { token: a.token });
    expect(r.status).toBe(204);
    const device = deviceSchema.parse(await readDoc('devices/aBox'));
    expect(device).toMatchObject({
      orgId: null,
      siteId: null,
      screenId: null,
      name: null,
      identifyUntil: null,
    });
    expect(device.operatorBox).toBeUndefined();
    expect(device.accountName).toBeUndefined();
  });

  it('frees a slot of the account’s TV limit', async () => {
    const { app, clock, a } = await setup();
    for (const [i, code] of ['H8N4RY', 'P9T2WZ'].entries()) {
      await seedBox(clock, { uid: `extra${i}`, code });
      await call(app, 'POST', '/api/pair', { token: a.token, body: { code } });
    }
    await seedBox(clock, { uid: 'fourth', code: 'C5D6EF' });
    const full = await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'C5D6EF' } });
    expect(full.status).toBe(403);
    expect((await call(app, 'DELETE', '/api/devices/aBox', { token: a.token })).status).toBe(204);
    const freed = await call(app, 'POST', '/api/pair', {
      token: a.token,
      body: { code: 'C5D6EF' },
    });
    expect(freed.status).toBe(200);
  });

  it('cannot unpair another org’s box, or one that does not exist (cross-org)', async () => {
    const { app, a, b } = await setup();
    const before = await readDoc('devices/aBox');
    const r = await call(app, 'DELETE', '/api/devices/aBox', { token: b.token });
    expect(r.status).toBe(404);
    expect(await readDoc('devices/aBox')).toEqual(before);
    expect((await call(app, 'DELETE', '/api/devices/ghost', { token: a.token })).status).toBe(404);
    expect(a.orgId).not.toBe(b.orgId);
  });

  it('is for account admins with a token only', async () => {
    const { app } = await setup();
    const op = await person('op@x.test');
    await auth.setCustomUserClaims(op.uid, { role: 'operator', org: 'org_x', sites: ['s'] });
    expect(
      (await call(app, 'DELETE', '/api/devices/aBox', { token: await op.token() })).status,
    ).toBe(403);
    expect(
      (await call(app, 'DELETE', '/api/devices/aBox', { token: await anonymousToken() })).status,
    ).toBe(403);
    expect((await call(app, 'DELETE', '/api/devices/aBox')).status).toBe(401);
    expect((await readDoc('devices/aBox'))?.orgId).not.toBeNull();
    expect((await db.collection('devices').get()).size).toBe(1);
  });
});

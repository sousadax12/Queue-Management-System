import { screenSchema, siteSchema } from '@qms/contract';
import { beforeEach, describe, expect, it } from 'vitest';
import {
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
import { MAX_SITES } from '../../src/sites.js';

beforeEach(clearEmulators);

// Source: task goal, "Establishments page (admins): add (name, time zone)... each new one gets a queues_only default screen".
describe('POST /api/sites', () => {
  async function setup() {
    const t = testApp();
    const admin = await signedUp(t.app, await person('owner@santos.test', { name: 'Santos' }));
    return { ...t, admin };
  }
  const add = (
    app: Awaited<ReturnType<typeof setup>>['app'],
    token: string,
    body: unknown = { name: 'Porto shop', timeZone: 'Europe/Lisbon' },
  ) => call(app, 'POST', '/api/sites', { token, body });

  it('adds an establishment with its queues_only default screen, in the account', async () => {
    const { app, admin } = await setup();
    const r = await add(app, admin.token, { name: '  Porto shop ', timeZone: 'Europe/Lisbon' });
    expect(r.status).toBe(201);
    const siteId = r.json?.siteId as string;
    const site = siteSchema.parse(await readDoc(`sites/${siteId}`));
    expect(site).toMatchObject({
      orgId: admin.orgId,
      name: 'Porto shop',
      timeZone: 'Europe/Lisbon',
      defaultScreenId: r.json?.screenId,
    });
    const screen = screenSchema.parse(
      await readDoc(`sites/${siteId}/screens/${site.defaultScreenId}`),
    );
    expect(screen).toMatchObject({ orgId: admin.orgId, template: 'queues_only' });
  });

  it('a TV can be paired into the new establishment', async () => {
    const { app, clock, admin } = await setup();
    const siteId = (await add(app, admin.token)).json?.siteId as string;
    await seedBox(clock, { uid: 'box1', code: 'K7M3QX' });
    const paired = await call(app, 'POST', '/api/pair', {
      token: admin.token,
      body: { code: 'K7M3QX', siteId },
    });
    expect(paired.status).toBe(200);
    expect(await readDoc('devices/box1')).toMatchObject({ siteId });
  });

  it('refuses a time zone that does not exist and a blank name', async () => {
    const { app, admin } = await setup();
    expect((await add(app, admin.token, { name: 'X', timeZone: 'Mars/Olympus' })).status).toBe(400);
    expect((await add(app, admin.token, { name: '   ', timeZone: 'UTC' })).status).toBe(400);
    expect((await db.collection('sites').get()).size).toBe(1);
  });

  it('is for admins: a manager is refused', async () => {
    const { app, admin } = await setup();
    const manager = await joined(app, admin, await person('m@santos.test'), { role: 'manager' });
    const r = await add(app, manager);
    expect(r.status).toBe(403);
    expect((await db.collection('sites').get()).size).toBe(1);
  });

  it('holds at most MAX_SITES establishments per account', async () => {
    const { app, admin } = await setup();
    for (let i = 1; i < MAX_SITES; i++) {
      expect((await add(app, admin.token, { name: `S${i}`, timeZone: 'UTC' })).status).toBe(201);
    }
    const r = await add(app, admin.token);
    expect(r.status).toBe(409);
    expect(r.json?.error).toBe('too_many_sites');
  });
});

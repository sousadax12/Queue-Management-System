import { deviceSchema, pairingQrPayload } from '@qms/contract';
import { Timestamp } from 'firebase-admin/firestore';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  anonymousToken,
  auth,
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

const MINUTE = 60_000;

async function twoAccounts() {
  const t = testApp();
  const a = await signedUp(t.app, await person('a@x.test', { name: 'Account A' }));
  const b = await signedUp(t.app, await person('b@x.test', { name: 'Account B' }));
  return { ...t, a, b };
}

// Source: task goal, POST /api/pair.
describe('POST /api/pair', () => {
  it('pairs a seeded code into the starter site, flags identify for 60 s and deletes the code', async () => {
    const { app, clock, a } = await twoAccounts();
    await seedBox(clock, { uid: 'tvOne', code: 'K7M3QX', ageMs: MINUTE });
    const r = await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      deviceUid: 'tvOne',
      orgId: a.orgId,
      siteId: a.siteId,
      name: 'TV K7M3QX',
    });

    const site = await readDoc(`sites/${a.siteId}`);
    const device = deviceSchema.parse(await readDoc('devices/tvOne'));
    expect(device).toMatchObject({
      orgId: a.orgId,
      siteId: a.siteId,
      screenId: site?.defaultScreenId,
    });
    expect(device.identifyUntil).toEqual({ __ts: new Date(clock.now + 60_000).toISOString() });
    expect(device.operatorBox).toBeUndefined();
    expect(await readDoc('pairingCodes/K7M3QX')).toBeNull();
  });

  it('reads a scanned link or a lower-case typed code', async () => {
    const { app, clock, a } = await twoAccounts();
    await seedBox(clock, { uid: 'tvOne', code: 'K7M3QX' });
    await seedBox(clock, { uid: 'tvTwo', code: 'H8N4RY' });
    const link = pairingQrPayload('https://qms.sousadax.cloud', 'K7M3QX');
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: link } })).status,
    ).toBe(200);
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: ' h8n4ry ' } })).status,
    ).toBe(200);
  });

  it('marks an operator-app box with the server-only field, but not a display box', async () => {
    const { app, clock, a } = await twoAccounts();
    await seedBox(clock, { uid: 'opBox', code: 'K7M3QX', app: 'operator' });
    await seedBox(clock, { uid: 'dispBox', code: 'H8N4RY', app: 'display' });
    await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } });
    await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'H8N4RY' } });
    expect((await readDoc('devices/opBox'))?.operatorBox).toBe(true);
    expect((await readDoc('devices/dispBox'))?.operatorBox).toBeUndefined();
  });

  // Source: the approved plan, "the TV names its account for 60 seconds after pairing".
  it('writes the pairing account’s name onto the box, so the TV can name it', async () => {
    const { app, clock, a, b } = await twoAccounts();
    await seedBox(clock, { uid: 'aBox', code: 'K7M3QX' });
    await seedBox(clock, { uid: 'bBox', code: 'H8N4RY' });
    await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } });
    await call(app, 'POST', '/api/pair', { token: b.token, body: { code: 'H8N4RY' } });
    expect(deviceSchema.parse(await readDoc('devices/aBox')).accountName).toBe('Account A');
    expect(deviceSchema.parse(await readDoc('devices/bBox')).accountName).toBe('Account B');
  });

  it('refuses a code over 15 minutes old by its server createdAt, and takes one just under', async () => {
    const { app, clock, a } = await twoAccounts();
    await seedBox(clock, { uid: 'old', code: 'K7M3QX', ageMs: 15 * MINUTE + 1000 });
    await seedBox(clock, { uid: 'fresh', code: 'H8N4RY', ageMs: 14 * MINUTE });
    const old = await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } });
    expect(old.status).toBe(410);
    expect(old.json?.error).toBe('code_expired');
    expect((await readDoc('devices/old'))?.orgId).toBeUndefined();
    expect(await readDoc('pairingCodes/K7M3QX')).not.toBeNull();
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'H8N4RY' } })).status,
    ).toBe(200);
  });

  it('refuses unknown and malformed codes', async () => {
    const { app, a } = await twoAccounts();
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'ZZZZZZ' } })).status,
    ).toBe(404);
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3Q0' } })).status,
    ).toBe(400);
    expect((await call(app, 'POST', '/api/pair', { token: a.token, body: {} })).status).toBe(400);
    expect(
      (
        await call(app, 'POST', '/api/pair', {
          token: a.token,
          body: { code: 'K7M3QX', orgId: 'x' },
        })
      ).status,
    ).toBe(400);
  });

  it('refuses a box that belongs to another org, leaving it and its code alone (cross-org)', async () => {
    const { app, clock, a, b } = await twoAccounts();
    await seedBox(clock, { uid: 'bBox', code: 'K7M3QX', orgId: b.orgId });
    const r = await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } });
    expect(r.status).toBe(409);
    expect(r.json?.error).toBe('device_in_other_org');
    expect(await readDoc('devices/bBox')).toMatchObject({ orgId: b.orgId, name: 'Other box' });
    expect(await readDoc('pairingCodes/K7M3QX')).not.toBeNull();
  });

  it('refuses a fourth box when the org is at maxDevices, but lets one of its own boxes re-pair', async () => {
    const { app, clock, a } = await twoAccounts();
    for (const [i, code] of ['K7M3QX', 'H8N4RY', 'P9T2WZ'].entries()) {
      await seedBox(clock, { uid: `tv${i}`, code });
      expect(
        (await call(app, 'POST', '/api/pair', { token: a.token, body: { code } })).status,
      ).toBe(200);
    }
    await seedBox(clock, { uid: 'tvFourth', code: 'C5D6EF' });
    const r = await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'C5D6EF' } });
    expect(r.status).toBe(403);
    expect(r.json?.error).toBe('device_limit');
    expect((await readDoc('devices/tvFourth'))?.orgId).toBeUndefined();
    expect(await readDoc('pairingCodes/C5D6EF')).not.toBeNull();

    // tv0 shows a new code while still in the org: that is a move, not a fourth box.
    await db.doc('pairingCodes/J2K3LM').set({
      uid: 'tv0',
      createdAt: Timestamp.fromMillis(clock.now),
      expiresAt: Timestamp.fromMillis(clock.now + 3_600_000),
    });
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'J2K3LM' } })).status,
    ).toBe(200);
  });

  it('refuses while the org is suspended, and after it is active again', async () => {
    const { app, clock, a } = await twoAccounts();
    await seedBox(clock, { uid: 'tvOne', code: 'K7M3QX' });
    await db.doc(`orgs/${a.orgId}`).update({ status: 'suspended' });
    const r = await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } });
    expect(r.status).toBe(403);
    expect(r.json?.error).toBe('account_not_active');
    expect((await readDoc('devices/tvOne'))?.orgId).toBeUndefined();
    await db.doc(`orgs/${a.orgId}`).update({ status: 'active' });
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'K7M3QX' } })).status,
    ).toBe(200);
  });

  it('is for account admins only: no account yet, an operator, a box and no token', async () => {
    const { app, clock } = await twoAccounts();
    await seedBox(clock, { uid: 'tvOne', code: 'K7M3QX' });
    const body = { code: 'K7M3QX' };
    const fresh = await person('fresh@x.test');
    expect(
      (await call(app, 'POST', '/api/pair', { token: await fresh.token(), body })).status,
    ).toBe(403);
    const op = await person('op@x.test');
    await auth.setCustomUserClaims(op.uid, { role: 'operator', org: 'org_x', sites: ['s'] });
    expect((await call(app, 'POST', '/api/pair', { token: await op.token(), body })).status).toBe(
      403,
    );
    expect(
      (await call(app, 'POST', '/api/pair', { token: await anonymousToken(), body })).status,
    ).toBe(403);
    expect((await call(app, 'POST', '/api/pair', { body })).status).toBe(401);
    expect(await readDoc('pairingCodes/K7M3QX')).not.toBeNull();
  });

  it('answers the 11th try of an account within an hour with 429, even for a good code, then recovers', async () => {
    const { app, clock, a, b } = await twoAccounts();
    for (let i = 0; i < 10; i++) {
      const r = await call(app, 'POST', '/api/pair', {
        token: a.token,
        body: { code: 'ZZZZZZ' },
        ip: `198.51.100.${i}`,
      });
      expect(r.status).toBe(404);
    }
    await seedBox(clock, { uid: 'tvOne', code: 'K7M3QX' });
    const eleventh = await call(app, 'POST', '/api/pair', {
      token: a.token,
      body: { code: 'K7M3QX' },
      ip: '198.51.100.99',
    });
    expect(eleventh.status).toBe(429);
    expect(await readDoc('pairingCodes/K7M3QX')).not.toBeNull();
    // Another account is not affected.
    expect(
      (
        await call(app, 'POST', '/api/pair', {
          token: b.token,
          body: { code: 'ZZZZZZ' },
          ip: '198.51.100.50',
        })
      ).status,
    ).toBe(404);
    clock.advance(61 * MINUTE);
    await db.doc('pairingCodes/K7M3QX').update({ createdAt: new Date(clock.now) });
    expect(
      (
        await call(app, 'POST', '/api/pair', {
          token: a.token,
          body: { code: 'K7M3QX' },
          ip: '198.51.100.99',
        })
      ).status,
    ).toBe(200);
  });

  it('answers the 11th try from one IP within an hour with 429, across accounts', async () => {
    const { app, a, b } = await twoAccounts();
    const ip = '198.51.100.7';
    for (let i = 0; i < 5; i++) {
      expect(
        (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'ZZZZZZ' }, ip }))
          .status,
      ).toBe(404);
      expect(
        (await call(app, 'POST', '/api/pair', { token: b.token, body: { code: 'ZZZZZZ' }, ip }))
          .status,
      ).toBe(404);
    }
    expect(
      (await call(app, 'POST', '/api/pair', { token: a.token, body: { code: 'ZZZZZZ' }, ip }))
        .status,
    ).toBe(429);
    expect(
      (
        await call(app, 'POST', '/api/pair', {
          token: b.token,
          body: { code: 'ZZZZZZ' },
          ip: '198.51.100.8',
        })
      ).status,
    ).toBe(404);
  });
});

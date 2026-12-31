import {
  LEGACY_QUEUE_FIELDS,
  orgSchema,
  queueSchema,
  screenSchema,
  siteSchema,
  userSchema,
} from '@qms/contract';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  anonymousToken,
  auth,
  call,
  clearEmulators,
  db,
  person,
  readDoc,
  testApp,
} from './helpers.js';

beforeEach(clearEmulators);

// Source: task goal, POST /api/account.
describe('POST /api/account', () => {
  it('creates the caller’s org, starter site, screen and queue, claims and mirror', async () => {
    const { app } = testApp();
    const ana = await person('ana@x.test', { name: 'Ana Silva' });
    const r = await call(app, 'POST', '/api/account', { token: await ana.token() });
    expect(r.status).toBe(201);
    const orgId = r.json?.orgId as string;
    const siteId = r.json?.siteId as string;
    expect(r.json).toMatchObject({ status: 'active', created: true });

    const org = orgSchema.parse(await readDoc(`orgs/${orgId}`));
    expect(org).toMatchObject({
      name: 'Ana Silva',
      status: 'active',
      maxDevices: 3,
      starterSiteId: siteId,
    });

    const site = siteSchema.parse(await readDoc(`sites/${siteId}`));
    expect(site.orgId).toBe(orgId);
    const screenId = site.defaultScreenId as string;
    expect(screenSchema.parse(await readDoc(`sites/${siteId}/screens/${screenId}`)).orgId).toBe(
      orgId,
    );

    const queues = await db.collection('queues').where('orgId', '==', orgId).get();
    expect(queues.size).toBe(1);
    const queue = queueSchema.parse(await readDoc(`queues/${queues.docs[0]?.id}`));
    expect(queue.siteId).toBe(siteId);
    // Every field the Flutter mapper reads must be present on the stored doc.
    for (const f of LEGACY_QUEUE_FIELDS) expect(queues.docs[0]?.get(f)).toBeDefined();

    const claims = (await auth.getUser(ana.uid)).customClaims;
    expect(claims).toEqual({ role: 'orgAdmin', org: orgId, sites: [] });
    expect(userSchema.parse(await readDoc(`users/${ana.uid}`))).toMatchObject({
      email: 'ana@x.test',
      role: 'orgAdmin',
      orgId,
    });
  });

  it('is idempotent: a second call, even with a stale token, creates nothing new', async () => {
    const { app } = testApp();
    const ana = await person('ana@x.test');
    const stale = await ana.token();
    const first = await call(app, 'POST', '/api/account', { token: stale });
    const createdAt = (await readDoc(`orgs/${first.json?.orgId as string}`))?.createdAt;
    const again = await call(app, 'POST', '/api/account', { token: stale });
    const afterClaims = await call(app, 'POST', '/api/account', { token: await ana.token() });
    expect(again.status).toBe(200);
    expect(afterClaims.status).toBe(200);
    expect(again.json).toMatchObject({ orgId: first.json?.orgId, created: false });
    for (const c of ['orgs', 'sites', 'queues', 'users']) {
      expect((await db.collection(c).get()).size).toBe(1);
    }
    expect((await readDoc(`orgs/${first.json?.orgId as string}`))?.createdAt).toEqual(createdAt);
  });

  it('names the org from the email when the account has no name', async () => {
    const { app } = testApp();
    const p = await person('bo.jones@x.test');
    const r = await call(app, 'POST', '/api/account', { token: await p.token() });
    expect((await readDoc(`orgs/${r.json?.orgId as string}`))?.name).toBe('bo.jones');
  });

  it('creates the org pending when sign-up needs approval, and keeps it pending on a repeat', async () => {
    const { app } = testApp({ signupApproval: true });
    const p = await person('ana@x.test');
    const r = await call(app, 'POST', '/api/account', { token: await p.token() });
    expect(r.json).toMatchObject({ status: 'pending' });
    const again = await call(app, 'POST', '/api/account', { token: await p.token() });
    expect(again.json).toMatchObject({ status: 'pending', created: false });
  });

  it('takes a time zone and locale for the starter site', async () => {
    const { app } = testApp();
    const p = await person('ana@x.test');
    const r = await call(app, 'POST', '/api/account', {
      token: await p.token(),
      body: { timeZone: 'Europe/Lisbon', locale: 'pt-PT' },
    });
    expect(await readDoc(`sites/${r.json?.siteId as string}`)).toMatchObject({
      timeZone: 'Europe/Lisbon',
      locale: 'pt-PT',
    });
    const bad = await person('bad@x.test');
    const refused = await call(app, 'POST', '/api/account', {
      token: await bad.token(),
      body: { timeZone: 'Mars/Base' },
    });
    expect(refused.status).toBe(400);
    expect((await db.collection('orgs').get()).size).toBe(1);
  });

  it('refuses an unverified email, an anonymous box and a missing or bad token, creating nothing', async () => {
    const { app } = testApp();
    const unverified = await person('u@x.test', { verified: false });
    expect(
      (await call(app, 'POST', '/api/account', { token: await unverified.token() })).status,
    ).toBe(403);
    expect(
      (await call(app, 'POST', '/api/account', { token: await anonymousToken() })).status,
    ).toBe(403);
    expect((await call(app, 'POST', '/api/account')).status).toBe(401);
    expect((await call(app, 'POST', '/api/account', { token: 'not-a-token' })).status).toBe(401);
    expect((await db.collection('orgs').get()).size).toBe(0);
    expect((await auth.getUser(unverified.uid)).customClaims ?? {}).toEqual({});
  });

  it('does not overwrite an existing role: an operator or platform admin gets 409', async () => {
    const { app } = testApp();
    const op = await person('op@x.test');
    await auth.setCustomUserClaims(op.uid, {
      role: 'operator',
      org: 'org_lojas_7Hq2',
      sites: ['s1'],
    });
    const r = await call(app, 'POST', '/api/account', { token: await op.token() });
    expect(r.status).toBe(409);
    expect((await auth.getUser(op.uid)).customClaims).toMatchObject({
      role: 'operator',
      org: 'org_lojas_7Hq2',
    });
    const admin = await person('pa@x.test');
    await auth.setCustomUserClaims(admin.uid, { role: 'platformAdmin', org: null, sites: [] });
    expect((await call(app, 'POST', '/api/account', { token: await admin.token() })).status).toBe(
      409,
    );
    expect((await db.collection('orgs').get()).size).toBe(0);
  });
});

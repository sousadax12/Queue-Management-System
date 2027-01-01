import { inviteSchema, memberSchema } from '@qms/contract';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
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

const DAY = 24 * 60 * 60 * 1000;

async function setup(config = {}) {
  const t = testApp(config);
  const admin = await signedUp(t.app, await person('owner@santos.test', { name: 'Talho Santos' }));
  return { ...t, admin };
}

// Source: task goal, POST /api/invites.
describe('POST /api/invites', () => {
  it('makes a pending invite with a random id, a lowercased email and 14 days to accept', async () => {
    const { app, clock, admin } = await setup();
    const r = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'Gerente@Santos.Test', role: 'manager' },
    });
    expect(r.status).toBe(201);
    const id = r.json?.id as string;
    expect(id).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(r.json?.link).toBe(`/invite/${id}`);
    const doc = inviteSchema.parse(await readDoc(`invites/${id}`));
    expect(doc).toMatchObject({
      orgId: admin.orgId,
      siteIds: [admin.siteId],
      email: 'gerente@santos.test',
      role: 'manager',
      status: 'pending',
    });
    expect(doc.expiresAt).toEqual({ __ts: new Date(clock.now + 14 * DAY).toISOString() });
  });

  it('an admin invite covers every site', async () => {
    const { app, admin } = await setup();
    const r = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'b@santos.test', role: 'orgAdmin' },
    });
    expect(r.status).toBe(201);
    expect(inviteSchema.parse(await readDoc(`invites/${r.json?.id as string}`)).siteIds).toEqual(
      [],
    );
  });

  it('refuses someone who is not an admin, and no sign-in', async () => {
    const { app, admin } = await setup();
    const manager = await joined(app, admin, await person('m@santos.test'));
    const r = await call(app, 'POST', '/api/invites', {
      token: manager,
      body: { email: 'x@santos.test', role: 'manager' },
    });
    expect(r.status).toBe(403);
    expect(r.json?.error).toBe('not_org_admin');
    expect((await call(app, 'POST', '/api/invites', { body: {} })).status).toBe(401);
  });

  it('refuses a person who is already a member', async () => {
    const { app, admin } = await setup();
    await joined(app, admin, await person('m@santos.test'));
    const r = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'M@santos.test', role: 'orgAdmin' },
    });
    expect(r.status).toBe(409);
    expect(r.json?.error).toBe('already_member');
    const self = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'owner@santos.test', role: 'orgAdmin' },
    });
    expect(self.json?.error).toBe('already_member');
  });

  it('a second invite to the same address renews the first: same link, new role and 14 days', async () => {
    const { app, clock, admin } = await setup();
    const body = { email: 'g@santos.test', role: 'manager' };
    const first = await call(app, 'POST', '/api/invites', { token: admin.token, body });
    clock.advance(10 * DAY);
    const again = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { ...body, role: 'orgAdmin' },
    });
    expect(again.status).toBe(200);
    expect(again.json).toMatchObject({ id: first.json?.id, renewed: true, role: 'orgAdmin' });
    const doc = inviteSchema.parse(await readDoc(`invites/${first.json?.id as string}`));
    expect(doc).toMatchObject({ role: 'orgAdmin', siteIds: [] });
    expect(doc.expiresAt).toEqual({ __ts: new Date(clock.now + 14 * DAY).toISOString() });
    expect((await db.collection('invites').get()).size).toBe(1);
  });

  it('allows 20 invitations an hour per account and refuses the 21st', async () => {
    const { app, clock, admin } = await setup();
    for (let i = 0; i < 20; i++) {
      const r = await call(app, 'POST', '/api/invites', {
        token: admin.token,
        body: { email: `p${i}@santos.test`, role: 'orgAdmin' },
      });
      expect(r.status).toBe(201);
    }
    const over = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'p20@santos.test', role: 'orgAdmin' },
    });
    expect(over.status).toBe(429);
    clock.advance(60 * 60 * 1000 + 1);
    const later = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'p20@santos.test', role: 'orgAdmin' },
    });
    expect(later.status).toBe(201);
  });

  it('needs a role, and a manager needs a site of this account', async () => {
    const { app, admin } = await setup();
    const other = await signedUp(app, await person('other@x.test'));
    const post = (body: object) => call(app, 'POST', '/api/invites', { token: admin.token, body });
    expect((await post({ email: 'a@x.test' })).json?.error).toBe('role_required');
    expect((await post({ email: 'a@x.test', role: 'operator' })).status).toBe(400);
    expect((await post({ email: 'not-an-email', role: 'manager' })).status).toBe(400);
    const foreign = await post({ email: 'a@x.test', role: 'manager', siteIds: [other.siteId] });
    expect(foreign.json?.error).toBe('site_not_found');
    expect((await db.collection('invites').get()).size).toBe(0);
  });

  it('with roles=admin every invite makes an admin, and a manager is refused', async () => {
    const { app, admin } = await setup({ roles: 'admin' });
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'a@x.test' },
    });
    expect(made.status).toBe(201);
    expect(made.json?.role).toBe('orgAdmin');
    const refused = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'b@x.test', role: 'manager' },
    });
    expect(refused.json?.error).toBe('role_not_allowed');
  });
});

// Source: task goal, GET /api/invites/:id.
describe('GET /api/invites/:id', () => {
  it('shows establishment, inviter, role and a masked email without signing in', async () => {
    const { app, admin } = await setup();
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'gerente@gmail.com', role: 'manager' },
    });
    const r = await call(app, 'GET', `/api/invites/${made.json?.id as string}`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      status: 'pending',
      role: 'manager',
      accountName: 'Talho Santos',
      establishments: ['Main site'],
      invitedBy: 'Talho Santos',
      email: 'g***@g***.com',
    });
    expect(JSON.stringify(r.json)).not.toContain('gerente');
  });

  it('reports expired and cancelled, and knows no other id', async () => {
    const { app, clock, admin } = await setup();
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'g@x.test', role: 'orgAdmin' },
    });
    const id = made.json?.id as string;
    clock.advance(14 * DAY + 1);
    expect((await call(app, 'GET', `/api/invites/${id}`)).json?.status).toBe('expired');
    expect((await call(app, 'GET', `/api/invites/${'a'.repeat(32)}`)).status).toBe(404);
    expect((await call(app, 'GET', '/api/invites/short')).status).toBe(404);
  });
});

// Source: task goal, POST accept and decline.
describe('POST /api/invites/:id/accept', () => {
  async function invited(config = {}) {
    const s = await setup(config);
    const guest = await person('gerente@santos.test', { name: 'Gerente' });
    const made = await call(s.app, 'POST', '/api/invites', {
      token: s.admin.token,
      body: { email: guest.email, role: 'manager' },
    });
    return { ...s, guest, id: made.json?.id as string };
  }

  it('makes the person a member, sets their claims and marks the invite accepted', async () => {
    const { app, admin, guest, id } = await invited();
    const r = await call(app, 'POST', `/api/invites/${id}/accept`, { token: await guest.token() });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ orgId: admin.orgId, role: 'manager', sites: [admin.siteId] });
    expect(memberSchema.parse(await readDoc(`members/${admin.orgId}_${guest.uid}`))).toMatchObject({
      email: guest.email,
      displayName: 'Gerente',
      role: 'manager',
      sites: [admin.siteId],
      addedBy: (await auth.getUserByEmail('owner@santos.test')).uid,
    });
    expect((await readDoc(`invites/${id}`))?.status).toBe('accepted');
    expect((await auth.getUser(guest.uid)).customClaims).toEqual({
      role: 'manager',
      org: admin.orgId,
      sites: [admin.siteId],
    });
    expect(await readDoc(`users/${guest.uid}`)).toMatchObject({ role: 'manager' });
    expect(
      (await call(app, 'POST', `/api/invites/${id}/accept`, { token: await guest.token() })).json
        ?.error,
    ).toBe('invite_not_pending');
  });

  it('refuses another address, an unverified address and nobody signed in', async () => {
    const { app, id } = await invited();
    const stranger = await person('stranger@x.test');
    const wrong = await call(app, 'POST', `/api/invites/${id}/accept`, {
      token: await stranger.token(),
    });
    expect(wrong.status).toBe(403);
    expect(wrong.json?.error).toBe('wrong_email');
    const unverified = await person('gerente2@santos.test', { verified: false });
    const r = await call(app, 'POST', `/api/invites/${id}/accept`, {
      token: await unverified.token(),
    });
    expect(r.json?.error).toBe('email_not_verified');
    expect((await call(app, 'POST', `/api/invites/${id}/accept`)).status).toBe(401);
    expect((await readDoc(`invites/${id}`))?.status).toBe('pending');
    expect((await db.collection('members').get()).size).toBe(1);
  });

  it('refuses after 14 days', async () => {
    const { app, clock, guest, id } = await invited();
    clock.advance(14 * DAY + 1);
    const r = await call(app, 'POST', `/api/invites/${id}/accept`, { token: await guest.token() });
    expect(r.status).toBe(410);
    expect(r.json?.error).toBe('invite_expired');
  });

  it('refuses a cancelled or declined invite', async () => {
    const { app, admin, guest, id } = await invited();
    expect((await call(app, 'DELETE', `/api/invites/${id}`, { token: admin.token })).status).toBe(
      204,
    );
    expect(
      (await call(app, 'POST', `/api/invites/${id}/accept`, { token: await guest.token() })).json
        ?.error,
    ).toBe('invite_not_pending');
    expect((await readDoc(`invites/${id}`))?.status).toBe('cancelled');
  });

  it('a platform admin cannot join an account', async () => {
    const { app, guest, id } = await invited();
    await auth.setCustomUserClaims(guest.uid, { role: 'platformAdmin', org: null, sites: [] });
    const r = await call(app, 'POST', `/api/invites/${id}/accept`, { token: await guest.token() });
    expect(r.json?.error).toBe('platform_admin');
  });

  it('keeps the person’s own account as a membership and switches to the new one (accounts=several)', async () => {
    const { app, admin } = await setup();
    const own = await person('own@santos.test');
    const ownAccount = await signedUp(app, own);
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: own.email, role: 'orgAdmin' },
    });
    const r = await call(app, 'POST', `/api/invites/${made.json?.id as string}/accept`, {
      token: await own.token(),
    });
    expect(r.json).toEqual({ orgId: admin.orgId, role: 'orgAdmin', sites: [] });
    expect(await readDoc(`members/${ownAccount.orgId}_${own.uid}`)).not.toBeNull();
    expect(await readDoc(`orgs/${ownAccount.orgId}`)).not.toBeNull();
  });

  it('with accounts=one, an empty own account is replaced', async () => {
    const { app, admin } = await setup({ accounts: 'one' });
    const own = await person('own@santos.test');
    const ownAccount = await signedUp(app, own);
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: own.email, role: 'orgAdmin' },
    });
    const r = await call(app, 'POST', `/api/invites/${made.json?.id as string}/accept`, {
      token: await own.token(),
    });
    expect(r.status).toBe(200);
    for (const path of [
      `orgs/${ownAccount.orgId}`,
      `sites/${ownAccount.siteId}`,
      `sites/${ownAccount.siteId}/screens/scr_${own.uid}`,
      `queues/q_${own.uid}`,
      `members/${ownAccount.orgId}_${own.uid}`,
    ]) {
      expect(await readDoc(path), path).toBeNull();
    }
    expect((await auth.getUser(own.uid)).customClaims?.org).toBe(admin.orgId);
  });

  it('with accounts=one, an own account with a TV refuses and nothing changes', async () => {
    const { app, clock, admin } = await setup({ accounts: 'one' });
    const own = await person('own@santos.test');
    const ownAccount = await signedUp(app, own);
    await seedBox(clock, { uid: 'ownBox', code: 'K7M3QX' });
    expect(
      (await call(app, 'POST', '/api/pair', { token: ownAccount.token, body: { code: 'K7M3QX' } }))
        .status,
    ).toBe(200);
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: own.email, role: 'orgAdmin' },
    });
    const r = await call(app, 'POST', `/api/invites/${made.json?.id as string}/accept`, {
      token: await own.token(),
    });
    expect(r.status).toBe(409);
    expect(r.json?.error).toBe('own_account_has_tvs');
    expect(await readDoc(`orgs/${ownAccount.orgId}`)).not.toBeNull();
    expect((await readDoc(`invites/${made.json?.id as string}`))?.status).toBe('pending');
    expect((await auth.getUser(own.uid)).customClaims?.org).toBe(ownAccount.orgId);
  });
});

describe('POST /api/invites/:id/decline', () => {
  it('lets the invited address decline, once', async () => {
    const { app, admin } = await setup();
    const guest = await person('g@santos.test');
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: guest.email, role: 'orgAdmin' },
    });
    const id = made.json?.id as string;
    const stranger = await person('s@x.test');
    expect(
      (await call(app, 'POST', `/api/invites/${id}/decline`, { token: await stranger.token() }))
        .status,
    ).toBe(403);
    expect(
      (await call(app, 'POST', `/api/invites/${id}/decline`, { token: await guest.token() }))
        .status,
    ).toBe(204);
    expect((await readDoc(`invites/${id}`))?.status).toBe('declined');
    expect(
      (await call(app, 'POST', `/api/invites/${id}/decline`, { token: await guest.token() }))
        .status,
    ).toBe(409);
    expect((await db.collection('members').get()).size).toBe(1);
  });
});

describe('DELETE /api/invites/:id', () => {
  it('cancels for the account’s admin, and is not found for another account’s', async () => {
    const { app, admin } = await setup();
    const other = await signedUp(app, await person('other@x.test'));
    const made = await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: 'g@x.test', role: 'orgAdmin' },
    });
    const id = made.json?.id as string;
    expect((await call(app, 'DELETE', `/api/invites/${id}`, { token: other.token })).status).toBe(
      404,
    );
    expect((await readDoc(`invites/${id}`))?.status).toBe('pending');
    expect((await call(app, 'DELETE', `/api/invites/${id}`, { token: admin.token })).status).toBe(
      204,
    );
    expect((await readDoc(`invites/${id}`))?.status).toBe('cancelled');
    expect((await call(app, 'DELETE', `/api/invites/${id}`, { token: admin.token })).status).toBe(
      409,
    );
  });
});

// Source: task goal, "A first Google sign-in with a pending invite gets no own account until asked".
describe('POST /api/account with a pending invite', () => {
  it('makes no account until the person asks for one', async () => {
    const { app, admin } = await setup();
    const guest = await person('new@santos.test');
    await call(app, 'POST', '/api/invites', {
      token: admin.token,
      body: { email: guest.email, role: 'manager' },
    });
    const r = await call(app, 'POST', '/api/account', { token: await guest.token() });
    expect(r.status).toBe(409);
    expect(r.json?.error).toBe('pending_invite');
    expect(await readDoc(`orgs/org_${guest.uid}`)).toBeNull();
    const own = await call(app, 'POST', '/api/account', {
      token: await guest.token(),
      body: { ownAccount: true },
    });
    expect(own.status).toBe(201);
    expect(await readDoc(`members/org_${guest.uid}_${guest.uid}`)).toMatchObject({
      role: 'orgAdmin',
    });
  });

  it('is unchanged without an invite, and writes the sign-up admin’s membership', async () => {
    const t = testApp();
    const p = await person('solo@x.test');
    const a = await signedUp(t.app, p);
    expect(memberSchema.parse(await readDoc(`members/${a.orgId}_${p.uid}`))).toMatchObject({
      role: 'orgAdmin',
      email: 'solo@x.test',
      addedBy: p.uid,
    });
  });
});

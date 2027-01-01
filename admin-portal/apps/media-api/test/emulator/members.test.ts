import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addSite,
  auth,
  call,
  clearEmulators,
  joined,
  person,
  readDoc,
  signedUp,
  testApp,
} from './helpers.js';

beforeEach(async () => {
  vi.restoreAllMocks();
  await clearEmulators();
});

/**
 * Firebase ID tokens carry whole seconds, so a token minted in the second of the revoke still
 * verifies in the emulator; what media-api owes is the revoke call, passed through for real.
 */
const revokes = () => vi.spyOn(auth, 'revokeRefreshTokens');

async function setup() {
  const t = testApp();
  const owner = await person('owner@santos.test');
  const admin = await signedUp(t.app, owner);
  const mp = await person('manager@santos.test');
  const manager = await joined(t.app, admin, mp);
  return { ...t, owner, admin, mp, manager };
}

// Source: task goal, PATCH and DELETE /api/members/:uid.
describe('PATCH /api/members/:uid', () => {
  it('changes a role, the claims with it, and ends the old session at once', async () => {
    const { app, admin, mp } = await setup();
    const revoked = revokes();
    const r = await call(app, 'PATCH', `/api/members/${mp.uid}`, {
      token: admin.token,
      body: { role: 'orgAdmin' },
    });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ role: 'orgAdmin', sites: [] });
    expect(await readDoc(`members/${admin.orgId}_${mp.uid}`)).toMatchObject({
      role: 'orgAdmin',
      sites: [],
    });
    expect((await auth.getUser(mp.uid)).customClaims).toMatchObject({
      role: 'orgAdmin',
      sites: [],
    });
    expect(revoked).toHaveBeenCalledWith(mp.uid);
    expect((await call(app, 'GET', '/api/me', { token: await mp.token() })).status).toBe(200);
  });

  it('changes a manager’s sites, only to sites of this account', async () => {
    const { app, admin, mp } = await setup();
    await addSite(admin.orgId, 'site_second', admin.siteId);
    const ok = await call(app, 'PATCH', `/api/members/${mp.uid}`, {
      token: admin.token,
      body: { sites: ['site_second'] },
    });
    expect(ok.json).toMatchObject({ sites: ['site_second'] });
    const other = await signedUp(app, await person('other@x.test'));
    const bad = await call(app, 'PATCH', `/api/members/${mp.uid}`, {
      token: admin.token,
      body: { sites: [other.siteId] },
    });
    expect(bad.json?.error).toBe('site_not_found');
    expect((await readDoc(`members/${admin.orgId}_${mp.uid}`))?.sites).toEqual(['site_second']);
  });

  it('is for admins, and never reaches a member of another account', async () => {
    const { app, admin, mp, manager } = await setup();
    const denied = await call(app, 'PATCH', `/api/members/${mp.uid}`, {
      token: manager,
      body: { role: 'orgAdmin' },
    });
    expect(denied.status).toBe(403);
    const other = await signedUp(app, await person('other@x.test'));
    const foreign = await call(app, 'PATCH', `/api/members/${mp.uid}`, {
      token: other.token,
      body: { role: 'orgAdmin' },
    });
    expect(foreign.status).toBe(404);
    expect((await readDoc(`members/${admin.orgId}_${mp.uid}`))?.role).toBe('manager');
  });

  it('never demotes the last admin', async () => {
    const { app, admin, owner } = await setup();
    const r = await call(app, 'PATCH', `/api/members/${owner.uid}`, {
      token: admin.token,
      body: { role: 'manager', sites: [admin.siteId] },
    });
    expect(r.status).toBe(409);
    expect(r.json?.error).toBe('last_admin');
    expect((await readDoc(`members/${admin.orgId}_${owner.uid}`))?.role).toBe('orgAdmin');
  });
});

describe('DELETE /api/members/:uid', () => {
  it('removes a member, revokes their sessions and clears their claims', async () => {
    const { app, admin, mp } = await setup();
    const revoked = revokes();
    const r = await call(app, 'DELETE', `/api/members/${mp.uid}`, { token: admin.token });
    expect(r.status).toBe(204);
    expect(await readDoc(`members/${admin.orgId}_${mp.uid}`)).toBeNull();
    expect(revoked).toHaveBeenCalledWith(mp.uid);
    const user = await auth.getUser(mp.uid);
    expect(user.customClaims?.role).toBeUndefined();
    expect(await readDoc(`users/${mp.uid}`)).toBeNull();
    const me = await call(app, 'GET', '/api/me', { token: await mp.token() });
    expect(me.json).toMatchObject({ active: null, memberships: [] });
  });

  it('moves a removed person to another account they belong to', async () => {
    const { app, admin } = await setup();
    const guest = await person('guest@x.test');
    const own = await signedUp(app, guest);
    await joined(app, admin, guest);
    await call(app, 'DELETE', `/api/members/${guest.uid}`, { token: admin.token });
    expect((await auth.getUser(guest.uid)).customClaims).toMatchObject({
      role: 'orgAdmin',
      org: own.orgId,
    });
  });

  it('lets anyone leave, but only admins remove other people', async () => {
    const { app, admin, mp, manager, owner } = await setup();
    const denied = await call(app, 'DELETE', `/api/members/${owner.uid}`, { token: manager });
    expect(denied.status).toBe(403);
    const left = await call(app, 'DELETE', `/api/members/${mp.uid}`, { token: manager });
    expect(left.status).toBe(204);
    expect(await readDoc(`members/${admin.orgId}_${mp.uid}`)).toBeNull();
  });

  it('is not found for a person who is not in the caller’s account', async () => {
    const { app, admin, mp } = await setup();
    const other = await signedUp(app, await person('other@x.test'));
    const r = await call(app, 'DELETE', `/api/members/${mp.uid}`, { token: other.token });
    expect(r.status).toBe(404);
    expect(await readDoc(`members/${admin.orgId}_${mp.uid}`)).not.toBeNull();
  });

  it('never removes the last admin, not even as leaving; a second admin lets the first go', async () => {
    const { app, admin, owner } = await setup();
    const refused = await call(app, 'DELETE', `/api/members/${owner.uid}`, { token: admin.token });
    expect(refused.status).toBe(409);
    expect(refused.json?.error).toBe('last_admin');
    const second = await person('second@santos.test');
    await joined(app, admin, second, { role: 'orgAdmin' });
    const left = await call(app, 'DELETE', `/api/members/${owner.uid}`, { token: admin.token });
    expect(left.status).toBe(204);
    const last = await call(app, 'DELETE', `/api/members/${second.uid}`, {
      token: await second.token(),
    });
    expect(last.json?.error).toBe('last_admin');
  });

  // Source: QUMS-48 plan, "Someone removed from their only account is a new customer at their
  // next Google sign-in, like any new person."
  it('a person removed from the account they signed up with is a new customer at their next sign-up', async () => {
    const { app, admin, owner } = await setup();
    const second = await person('second@santos.test');
    const secondToken = await joined(app, admin, second, { role: 'orgAdmin' });
    const removed = await call(app, 'DELETE', `/api/members/${owner.uid}`, { token: secondToken });
    expect(removed.status).toBe(204);

    const again = await call(app, 'POST', '/api/account', { token: await owner.token() });
    expect(again.status).toBe(201);
    expect(again.json?.orgId).not.toBe(admin.orgId);
    expect(await readDoc(`members/${admin.orgId}_${owner.uid}`)).toBeNull();
    expect(await readDoc(`members/${again.json?.orgId as string}_${owner.uid}`)).toMatchObject({
      role: 'orgAdmin',
    });
    expect((await auth.getUser(owner.uid)).customClaims?.org).toBe(again.json?.orgId);
    const same = await call(app, 'POST', '/api/account', { token: await owner.token() });
    expect(same.json).toMatchObject({ orgId: again.json?.orgId, created: false });
    const gone = await call(app, 'DELETE', `/api/members/${owner.uid}`, { token: secondToken });
    expect(gone.status).toBe(404);
  });

  it('a person who left is also a new customer, and the old account keeps its admin', async () => {
    const { app, admin, owner } = await setup();
    const second = await person('second@santos.test');
    await joined(app, admin, second, { role: 'orgAdmin' });
    const left = await call(app, 'DELETE', `/api/members/${owner.uid}`, { token: admin.token });
    expect(left.status).toBe(204);
    const r = await call(app, 'POST', '/api/account', { token: await owner.token() });
    expect(r.json?.orgId).not.toBe(admin.orgId);
    expect(await readDoc(`members/${admin.orgId}_${second.uid}`)).toMatchObject({
      role: 'orgAdmin',
    });
    expect(await readDoc(`members/${admin.orgId}_${owner.uid}`)).toBeNull();
  });
});

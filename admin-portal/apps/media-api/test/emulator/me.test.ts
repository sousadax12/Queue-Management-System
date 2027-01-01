import { beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
  call,
  clearEmulators,
  joined,
  person,
  readDoc,
  signedUp,
  testApp,
} from './helpers.js';

beforeEach(clearEmulators);

// Source: task goal, GET /api/me and POST /api/me/active.
describe('GET /api/me and POST /api/me/active', () => {
  async function twoAccounts(config = {}) {
    const t = testApp(config);
    const santos = await signedUp(t.app, await person('santos@x.test', { name: 'Santos' }));
    const guest = await person('guest@x.test', { name: 'Guest' });
    const mine = await signedUp(t.app, guest);
    await joined(t.app, santos, guest, { role: 'manager' });
    return { ...t, santos, guest, mine };
  }

  it('lists every account, the one in use, and invitations waiting', async () => {
    const { app, guest, santos, mine } = await twoAccounts();
    const third = await signedUp(app, await person('third@x.test', { name: 'Third' }));
    const waiting = await call(app, 'POST', '/api/invites', {
      token: third.token,
      body: { email: guest.email, role: 'orgAdmin' },
    });
    const r = await call(app, 'GET', '/api/me', { token: await guest.token() });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      email: 'guest@x.test',
      active: { orgId: santos.orgId, role: 'manager', sites: [santos.siteId] },
      invites: [{ id: waiting.json?.id, accountName: 'Third', role: 'orgAdmin' }],
    });
    const memberships = (r.json?.memberships ?? []) as {
      orgId: string;
      accountName: string;
      role: string;
    }[];
    expect(memberships.map((m) => [m.orgId, m.accountName, m.role]).sort()).toEqual(
      [
        [mine.orgId, 'Guest', 'orgAdmin'],
        [santos.orgId, 'Santos', 'manager'],
      ].sort(),
    );
  });

  it('switches the claims and the mirror to another membership', async () => {
    const { app, guest, mine } = await twoAccounts();
    const r = await call(app, 'POST', '/api/me/active', {
      token: await guest.token(),
      body: { orgId: mine.orgId },
    });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ orgId: mine.orgId, role: 'orgAdmin', sites: [] });
    expect((await auth.getUser(guest.uid)).customClaims).toEqual({
      role: 'orgAdmin',
      org: mine.orgId,
      sites: [],
    });
    expect(await readDoc(`users/${guest.uid}`)).toMatchObject({
      orgId: mine.orgId,
      role: 'orgAdmin',
    });
    const me = await call(app, 'GET', '/api/me', { token: await guest.token() });
    expect(me.json?.active).toEqual({ orgId: mine.orgId, role: 'orgAdmin', sites: [] });
  });

  it('refuses an account the person is not in, and leaves the claims', async () => {
    const { app, guest, santos } = await twoAccounts();
    const stranger = await signedUp(app, await person('stranger@x.test'));
    const r = await call(app, 'POST', '/api/me/active', {
      token: await guest.token(),
      body: { orgId: stranger.orgId },
    });
    expect(r.status).toBe(403);
    expect(r.json?.error).toBe('not_a_member');
    expect((await auth.getUser(guest.uid)).customClaims?.org).toBe(santos.orgId);
    expect(
      (await call(app, 'POST', '/api/me/active', { token: await guest.token(), body: {} })).status,
    ).toBe(400);
  });

  it('with accounts=one there is nothing to switch', async () => {
    const t = testApp({ accounts: 'one' });
    const a = await person('a@x.test');
    const acc = await signedUp(t.app, a);
    const r = await call(t.app, 'POST', '/api/me/active', {
      token: await a.token(),
      body: { orgId: acc.orgId },
    });
    expect(r.status).toBe(409);
    expect(r.json?.error).toBe('single_account');
  });
});

import type { CustomClaims } from '@qms/contract';
import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { ApiError, createApi } from '../src/api';
import { isAdmin, managesTvs, scopeOf } from '../src/auth/guard';
import { inviteLink, toInviteRow, toMemberRow } from '../src/data/people';

const admin: CustomClaims = { role: 'orgAdmin', org: 'org_a', sites: [] };
const manager: CustomClaims = { role: 'manager', org: 'org_a', sites: ['site_1'] };
const operator: CustomClaims = { role: 'operator', org: 'org_a', sites: ['site_1'] };
const platform: CustomClaims = { role: 'platformAdmin', org: null, sites: [] };

describe('who manages TVs and people', () => {
  it('lets admins and managers manage TVs, and neither operators nor platform admins', () => {
    expect([admin, manager, operator, platform].map(managesTvs)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('lets only admins manage people', () => {
    expect([admin, manager, operator, platform].map(isAdmin)).toEqual([true, false, false, false]);
  });

  it("narrows a manager's queries to their establishments and nobody else's", () => {
    const two: CustomClaims = { ...manager, sites: ['site_1', 'site_2'] };
    expect([admin, manager, two, operator].map(scopeOf)).toEqual([
      null,
      ['site_1'],
      ['site_1', 'site_2'],
      null,
    ]);
  });
});

describe('people rows from Firestore', () => {
  const now = Date.UTC(2027, 0, 5);
  const invite = (over: Record<string, unknown>) => ({
    email: 'sousadax12@gmail.com',
    role: 'manager',
    status: 'pending',
    expiresAt: Timestamp.fromMillis(now + 86_400_000),
    ...over,
  });

  it('reads a pending invite that is still open', () => {
    expect(toInviteRow('abc', invite({}), now)).toEqual({
      id: 'abc',
      email: 'sousadax12@gmail.com',
      role: 'manager',
      siteIds: [],
      expiresAtMs: now + 86_400_000,
    });
  });

  // Source: task goal, "Invites pick establishments for a Manager".
  it('reads the establishments a manager is invited to and is a member of', () => {
    expect(toInviteRow('abc', invite({ siteIds: ['site_1', 'site_2'] }), now)?.siteIds).toEqual([
      'site_1',
      'site_2',
    ]);
    const member = { uid: 'u1', email: 'm@x.test', displayName: null, role: 'manager' };
    expect(toMemberRow({ ...member, sites: ['site_1', 'site_2', 7] })?.sites).toEqual([
      'site_1',
      'site_2',
    ]);
  });

  it('drops an invite past its date, because expiry is not stored', () => {
    expect(
      toInviteRow('abc', invite({ expiresAt: Timestamp.fromMillis(now - 1) }), now),
    ).toBeNull();
  });

  it('drops an invite that was answered or cancelled', () => {
    for (const status of ['accepted', 'declined', 'cancelled']) {
      expect(toInviteRow('abc', invite({ status }), now)).toBeNull();
    }
  });

  it('reads a member, and skips one with a role the portal does not know', () => {
    const base = { uid: 'u1', email: 'talhosantos@gmail.com', displayName: '' };
    expect(toMemberRow({ ...base, role: 'orgAdmin' })).toEqual({
      uid: 'u1',
      email: 'talhosantos@gmail.com',
      displayName: null,
      role: 'orgAdmin',
      sites: [],
    });
    expect(toMemberRow({ ...base, role: 'platformAdmin' })).toBeNull();
  });

  it('builds the link an admin shares', () => {
    expect(inviteLink('https://queues.example.com', 'abc')).toBe(
      'https://queues.example.com/invite/abc',
    );
  });
});

describe('the server calls for shared management', () => {
  const recorder = (status = 200, body: unknown = {}) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn: typeof fetch = (input, init) => {
      calls.push({ url: input as string, init: init ?? {} });
      return Promise.resolve(
        new Response(status === 204 ? null : JSON.stringify(body), { status }),
      );
    };
    return { calls, api: createApi('https://api.example', () => Promise.resolve('tok'), fetchFn) };
  };

  it('reads an invitation without signing in', async () => {
    const { api, calls } = recorder(200, { id: 'abc', status: 'pending' });
    await api.describeInvite('abc');
    expect(calls[0]?.url).toBe('https://api.example/api/invites/abc');
    expect(calls[0]?.init.headers).not.toHaveProperty('Authorization');
  });

  it('sends the token for everything that answers for a person', async () => {
    const { api, calls } = recorder(204);
    await api.acceptInvite('abc');
    await api.removeMember('u 1');
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([
      ['POST', 'https://api.example/api/invites/abc/accept'],
      ['DELETE', 'https://api.example/api/members/u%201'],
    ]);
    expect(calls[0]?.init.headers).toHaveProperty('Authorization', 'Bearer tok');
  });

  // Source: task goal, "/api/pair takes siteId" and a TV moves between establishments.
  it('names the establishment when pairing into it, and only then', async () => {
    const { api, calls } = recorder(200, {});
    await api.pair('K7M3QX');
    await api.pair('K7M3QX', 'site_2');
    await api.moveTv('tv 1', 'site_2');
    await api.createEstablishment({ name: 'Porto', timeZone: 'Europe/Lisbon' });
    const bodies = calls.map((c) => JSON.parse(c.init.body as string) as Record<string, unknown>);
    expect(bodies).toEqual([
      { code: 'K7M3QX' },
      { code: 'K7M3QX', siteId: 'site_2' },
      { siteId: 'site_2' },
      { name: 'Porto', timeZone: 'Europe/Lisbon' },
    ]);
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.example/api/pair',
      'https://api.example/api/pair',
      'https://api.example/api/devices/tv%201/move',
      'https://api.example/api/sites',
    ]);
  });

  it('asks for an own account only when told to', async () => {
    const { api, calls } = recorder(201, {
      orgId: 'o',
      siteId: 's',
      status: 'active',
      created: true,
    });
    await api.createAccount();
    await api.createAccount(true);
    const bodies = calls.map((c) => JSON.parse(c.init.body as string) as Record<string, unknown>);
    expect(bodies[0]).not.toHaveProperty('ownAccount');
    expect(bodies[1]).toHaveProperty('ownAccount', true);
  });

  it("keeps the server's reason and machine code for a refusal", async () => {
    const { api } = recorder(409, {
      error: 'last_admin',
      message: 'An account always keeps at least one admin',
    });
    await expect(api.removeMember('u1')).rejects.toMatchObject({
      status: 409,
      code: 'last_admin',
      message: 'An account always keeps at least one admin',
    });
    await expect(api.removeMember('u1')).rejects.toBeInstanceOf(ApiError);
  });
});

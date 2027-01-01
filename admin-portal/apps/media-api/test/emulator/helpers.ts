import { loadFixtureFile } from '@qms/contract/fixtures';
import { connect, fromFirestore, resolveTarget } from '@qms/contract/admin';
import { Timestamp } from 'firebase-admin/firestore';
import type { Hono } from 'hono';
import { createApp } from '../../src/app.js';
import type { Env } from '../../src/auth.js';
import { type Config, loadConfig } from '../../src/config.js';

const target = resolveTarget();
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run emulator tests with `pnpm test:emulator` (firebase emulators:exec).');
}
export const { db, auth } = connect(target);

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const PASSWORD = 'correct horse battery';

export async function clearEmulators(): Promise<void> {
  if (target.kind !== 'emulator') throw new Error('refusing to clear a real project');
  const fs = await fetch(
    `http://${target.host}/emulator/v1/projects/${target.projectId}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  const au = await fetch(`http://${authHost}/emulator/v1/projects/${target.projectId}/accounts`, {
    method: 'DELETE',
  });
  if (!fs.ok || !au.ok) throw new Error(`clearing the emulators failed: ${fs.status} ${au.status}`);
}

async function identityToolkit(
  path: string,
  body: object,
): Promise<{ idToken: string; localId: string }> {
  const res = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/${path}?key=demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, returnSecureToken: true }),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as { idToken: string; localId: string };
}

export interface Person {
  uid: string;
  email: string;
  /** An ID token as of now; call `token()` again to see claims set since. */
  token: () => Promise<string>;
}

/** A password account in the Auth emulator, verified unless said otherwise. */
export async function person(
  email: string,
  opts: { verified?: boolean; name?: string } = {},
): Promise<Person> {
  const { localId } = await identityToolkit('accounts:signUp', { email, password: PASSWORD });
  await auth.updateUser(localId, {
    emailVerified: opts.verified ?? true,
    ...(opts.name ? { displayName: opts.name } : {}),
  });
  return {
    uid: localId,
    email,
    token: async () =>
      (await identityToolkit('accounts:signInWithPassword', { email, password: PASSWORD })).idToken,
  };
}

/** A TV box's anonymous sign-in. */
export async function anonymousToken(): Promise<string> {
  return (await identityToolkit('accounts:signUp', {})).idToken;
}

export interface Clock {
  now: number;
  advance(ms: number): void;
}

export function testApp(overrides: Partial<Config> = {}): {
  app: Hono<Env>;
  clock: Clock;
  config: Config;
} {
  const config: Config = {
    ...loadConfig({ FIRESTORE_EMULATOR_HOST: target.kind === 'emulator' ? target.host : '' }),
    ...overrides,
  };
  const clock: Clock = {
    now: Date.now(),
    advance(ms) {
      this.now += ms;
    },
  };
  return { app: createApp({ auth, db, config, now: () => clock.now }), clock, config };
}

export async function call(
  app: Hono<Env>,
  method: 'POST' | 'DELETE' | 'GET' | 'PATCH',
  path: string,
  opts: { token?: string; body?: unknown; ip?: string } = {},
): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.ip) headers['X-Forwarded-For'] = `203.0.113.9, ${opts.ip}`;
  const res = await app.request(path, {
    method,
    headers,
    ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    json: text.startsWith('{') ? (JSON.parse(text) as Record<string, unknown>) : null,
  };
}

/** The account a signed-up person gets, with a token that carries its claims. */
export async function signedUp(
  app: Hono<Env>,
  p: Person,
): Promise<{ token: string; orgId: string; siteId: string }> {
  const r = await call(app, 'POST', '/api/account', { token: await p.token() });
  if (r.status !== 201 && r.status !== 200) throw new Error(`sign-up failed: ${JSON.stringify(r)}`);
  return {
    token: await p.token(),
    orgId: r.json?.orgId as string,
    siteId: r.json?.siteId as string,
  };
}

const FIXTURE_INFO = (
  loadFixtureFile('devices.json')['devices/tvPortoLeft01uidAAAAAAAAAA'] as { info: object }
).info;

/** An unclaimed box and its pairing code, `ageMs` old at the test clock's time. */
export async function seedBox(
  clock: Clock,
  opts: { uid: string; code: string; ageMs?: number; app?: 'display' | 'operator'; orgId?: string },
): Promise<void> {
  await db.doc(`devices/${opts.uid}`).set({
    info: { ...FIXTURE_INFO, ...(opts.app ? { app: opts.app } : {}) },
    status: {
      nowPlaying: null,
      cacheBytes: 0,
      freeBytes: 1,
      lastSyncAt: null,
      pendingItems: 0,
      lastError: null,
    },
    lastSeenAt: Timestamp.fromMillis(clock.now),
    ...(opts.orgId
      ? { orgId: opts.orgId, siteId: 'site_other', screenId: null, name: 'Other box' }
      : {}),
  });
  const createdAt = Timestamp.fromMillis(clock.now - (opts.ageMs ?? 0));
  await db.doc(`pairingCodes/${opts.code}`).set({
    uid: opts.uid,
    createdAt,
    expiresAt: Timestamp.fromMillis(createdAt.toMillis() + 3_600_000),
  });
}

export async function readDoc(path: string): Promise<Record<string, unknown> | null> {
  const snap = await db.doc(path).get();
  return snap.exists ? (fromFirestore(snap.data()) as Record<string, unknown>) : null;
}

/** A second establishment in the account, copied from its starter site, so a box can pair into it. */
export async function addSite(orgId: string, siteId: string, from: string): Promise<string> {
  const site = (await readDoc(`sites/${from}`)) as { defaultScreenId: string };
  const screenId = `scr_${siteId}`;
  await db
    .doc(`sites/${siteId}`)
    .set({ ...site, orgId, name: `Site ${siteId}`, defaultScreenId: screenId });
  const screen = (await readDoc(`sites/${from}/screens/${site.defaultScreenId}`)) as object;
  await db.doc(`sites/${siteId}/screens/${screenId}`).set(screen);
  return screenId;
}

/** `p` accepts an invitation from `admin`'s account; returns a token carrying the new claims. */
export async function joined(
  app: Hono<Env>,
  admin: { token: string },
  p: Person,
  body: { role?: 'orgAdmin' | 'manager'; siteIds?: string[] } = { role: 'manager' },
): Promise<string> {
  const made = await call(app, 'POST', '/api/invites', {
    token: admin.token,
    body: { email: p.email, ...body },
  });
  if (made.status !== 201) throw new Error(`invite failed: ${JSON.stringify(made)}`);
  const accepted = await call(app, 'POST', `/api/invites/${made.json?.id as string}/accept`, {
    token: await p.token(),
  });
  if (accepted.status !== 200) throw new Error(`accept failed: ${JSON.stringify(accepted)}`);
  return p.token();
}

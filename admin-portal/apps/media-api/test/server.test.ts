import { serve } from '@hono/node-server';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp, clientIp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { RateLimiter } from '../src/rate-limit.js';

describe('rate limiter', () => {
  it('allows 10 tries in a window, refuses the 11th, and recovers when the window passes', () => {
    const r = new RateLimiter(10, 3_600_000);
    for (let i = 0; i < 10; i++) expect(r.take('k', 1000 + i)).toBe(true);
    expect(r.take('k', 2000)).toBe(false);
    expect(r.take('other', 2000)).toBe(true);
    expect(r.take('k', 1000 + 3_600_000 + 5)).toBe(true);
  });

  it('does not count a refused try against the window', () => {
    const r = new RateLimiter(1, 1000);
    expect(r.take('k', 0)).toBe(true);
    for (let t = 100; t < 900; t += 100) expect(r.take('k', t)).toBe(false);
    expect(r.take('k', 1001)).toBe(true);
  });
});

describe('client address', () => {
  it('takes the address the trusted proxy appended, not what the client claimed', () => {
    expect(clientIp('6.6.6.6, 203.0.113.5', 1, '10.0.0.2')).toBe('203.0.113.5');
    expect(clientIp('6.6.6.6, 203.0.113.5, 10.1.1.1', 2, undefined)).toBe('203.0.113.5');
  });

  it('uses the socket without a proxy, and ignores the header then', () => {
    expect(clientIp('6.6.6.6', 0, '192.0.2.4')).toBe('192.0.2.4');
    expect(clientIp(undefined, 1, '192.0.2.4')).toBe('192.0.2.4');
    expect(clientIp(undefined, 1, undefined)).toBe('unknown');
  });
});

describe('configuration', () => {
  it('refuses to start without a project unless an emulator is named', () => {
    expect(() => loadConfig({})).toThrow(/FIREBASE_PROJECT_ID/);
    expect(loadConfig({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }).target.kind).toBe('emulator');
  });

  it('reads the settings', () => {
    const env = { FIREBASE_PROJECT_ID: 'my-project' };
    expect(loadConfig(env)).toMatchObject({
      trustProxyHops: 1,
      corsOrigins: [],
      target: { kind: 'project', projectId: 'my-project' },
    });
    expect(
      loadConfig({ ...env, CORS_ORIGINS: 'https://a.test, https://b.test', PORT: '9000' }),
    ).toMatchObject({ port: 9000, corsOrigins: ['https://a.test', 'https://b.test'] });
    expect(() => loadConfig({ ...env, PORT: 'x' })).toThrow(/PORT/);
  });

  // Source: QUMS-48 plan answers, roles=choose|admin and accounts=several|one.
  it('reads the roles and accounts settings, defaulting to the approved answers', () => {
    const env = { FIREBASE_PROJECT_ID: 'my-project' };
    expect(loadConfig(env)).toMatchObject({ roles: 'choose', accounts: 'several' });
    expect(loadConfig({ ...env, INVITE_ROLES: 'admin', ACCOUNTS: 'one' })).toMatchObject({
      roles: 'admin',
      accounts: 'one',
    });
    expect(() => loadConfig({ ...env, ACCOUNTS: 'many' })).toThrow(/ACCOUNTS/);
  });
});

describe('the HTTP server', () => {
  it('answers /healthz without Firebase, and JSON errors elsewhere', async () => {
    const app = createApp({
      auth: undefined as never,
      db: undefined as never,
      config: loadConfig({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' }),
      now: () => 0,
    });
    const server = serve({ fetch: app.fetch, port: 0 });
    try {
      await new Promise((r) => server.once('listening', r));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const health = await fetch(`${base}/healthz`);
      expect(health.status).toBe(200);
      expect(await health.text()).toBe('ok\n');
      const missing = await fetch(`${base}/api/nope`, { method: 'POST' });
      expect(missing.status).toBe(404);
      expect(await missing.json()).toMatchObject({ error: 'not_found' });
      const noToken = await fetch(`${base}/api/account`, { method: 'POST' });
      expect(noToken.status).toBe(401);
    } finally {
      server.close();
    }
  });
});

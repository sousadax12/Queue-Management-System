/**
 * The container's start script turns env vars into nginx config: the portal's own domain serves
 * Firebase's sign-in handler (/__/auth/ proxied to <project>.firebaseapp.com and
 * /__/firebase/init.json), and /api/ reaches the server.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const script = join(__dirname, '../docker/40-qms-env.sh');
let dir = '';
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(env: Record<string, string>): { proxy: string; envJs: string } {
  dir = mkdtempSync(join(tmpdir(), 'qms-env-'));
  const resolv = join(dir, 'resolv.conf');
  writeFileSync(resolv, 'search svc.local\nnameserver 10.0.0.2\nnameserver 10.0.0.3\n');
  execFileSync('sh', [script], {
    env: { PATH: process.env.PATH ?? '', QMS_ENV_DIR: dir, QMS_RESOLV_CONF: resolv, ...env },
    stdio: 'pipe',
  });
  return {
    proxy: readFileSync(join(dir, 'proxy.conf'), 'utf8'),
    envJs: readFileSync(join(dir, 'env.js'), 'utf8'),
  };
}

const firebase = {
  VITE_FIREBASE_PROJECT_ID: 'qms-prod',
  VITE_FIREBASE_API_KEY: 'AIzaSyD-example_key',
  VITE_FIREBASE_APP_ID: '1:123456:web:abcdef',
};

describe('docker/40-qms-env.sh', () => {
  it('proxies the sign-in handler and serves init.json with the portal host as authDomain', () => {
    const { proxy } = run({ ...firebase, API_UPSTREAM: 'http://qms-api:8080' });
    expect(proxy).toContain('location /__/auth/ {');
    expect(proxy).toContain('set $firebase_handler https://qms-prod.firebaseapp.com;');
    expect(proxy).toContain('proxy_pass $firebase_handler;');
    expect(proxy).toContain('proxy_ssl_verify on;');
    expect(proxy).toContain('proxy_set_header Host qms-prod.firebaseapp.com;');
    expect(proxy).toContain('location = /__/firebase/init.json {');
    expect(proxy).toContain(
      `return 200 '{"apiKey":"AIzaSyD-example_key","appId":"1:123456:web:abcdef","authDomain":"$host","projectId":"qms-prod"}';`,
    );
    expect(proxy).toContain('set $api_upstream http://qms-api:8080;');
    expect(proxy).toContain('proxy_pass $api_upstream;');
  });

  it('resolves the proxy hosts per request through the first nameserver', () => {
    const { proxy } = run({ ...firebase, API_UPSTREAM: 'http://qms-api:8080' });
    expect(proxy).toContain('resolver 10.0.0.2 valid=30s ipv6=off;');
  });

  it('refuses a value with a second line, which would add directives to the config', () => {
    const { proxy } = run({
      ...firebase,
      VITE_FIREBASE_PROJECT_ID: 'qms-prod\nserver_name evil',
      API_UPSTREAM: 'http://qms-api:8080\nlocation /x { return 200; }',
    });
    expect(proxy).not.toContain('evil');
    expect(proxy).not.toContain('location /x');
    expect(proxy).toContain('return 503');
  });

  it('writes no proxy for a project id that is not a plain project id', () => {
    const { proxy } = run({
      ...firebase,
      VITE_FIREBASE_PROJECT_ID: 'x.evil.test; return 200',
      API_UPSTREAM: 'http://qms-api:8080',
    });
    expect(proxy).not.toContain('__/auth');
    expect(proxy).not.toContain('evil');
  });

  it('answers 503 on /api/ when no server is configured, and keeps the VITE_ settings in env.js', () => {
    const { proxy, envJs } = run({ ...firebase });
    expect(proxy).toMatch(/location \/api\/ \{[^}]*return 503/);
    expect(envJs).toContain('"VITE_FIREBASE_PROJECT_ID": "qms-prod"');
  });

  it('ignores an upstream with a path or extra directives', () => {
    const { proxy } = run({ ...firebase, API_UPSTREAM: 'http://api:8080; proxy_pass http://x' });
    expect(proxy).toContain('return 503');
    expect(proxy).not.toContain('proxy_pass http://');
  });
});

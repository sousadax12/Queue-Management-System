/** Task: the portal is a PWA that Chrome reports installable, and its worker caches the app shell only. */
import { type Page, chromium, expect, test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signInWithGoogle } from './support';

test('Chrome reports the portal installable, and the worker caches only the shell', async () => {
  // Chrome refuses to install from the incognito-like contexts Playwright makes by default.
  const profile = mkdtempSync(join(tmpdir(), 'qms-profile-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    baseURL: 'http://127.0.0.1:4173',
  });
  try {
    await run(context.pages()[0] ?? (await context.newPage()));
  } finally {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  }
});

async function run(page: Page) {
  await page.goto('/');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as {
    installabilityErrors: { errorId: string }[];
  };
  expect(installabilityErrors).toEqual([]);

  const manifest = (await (await page.request.get('/manifest.webmanifest')).json()) as {
    display: string;
    icons: { sizes: string; purpose?: string }[];
  };
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((i) => `${i.sizes}${i.purpose ? ` ${i.purpose}` : ''}`)).toEqual([
    '192x192',
    '512x512',
    '512x512 maskable',
  ]);

  // Sign in and load Your TVs, so Firestore and /api traffic has happened under the worker.
  await signInWithGoogle(page);
  await expect(page.getByRole('heading', { name: 'Your TVs' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) urls.push(req.url);
    }
    return urls;
  });
  expect(cached.length).toBeGreaterThan(5);
  for (const url of cached) {
    const { origin, pathname } = new URL(url);
    expect(origin).toBe('http://127.0.0.1:4173');
    expect(pathname).not.toMatch(/^\/(api|__|env\.js)/);
  }
  expect(cached.some((u) => u.endsWith('.wasm'))).toBe(true);
}

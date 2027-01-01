/**
 * A customer signs in with Google and adds a TV by pointing the portal's camera at the QR code on
 * it, or by typing its code. Also covers the TV list with Remove, a refused scan, and the camera
 * staying on one route.
 */
import { expect, test } from '@playwright/test';
import { SEEDED_SCAN_CODE } from '../playwright.config';
import {
  claimsOf,
  deviceData,
  deviceOrg,
  screenOf,
  seedBox,
  signInWithGoogle,
  starterSiteOf,
} from './support';

test('first Google sign-in sets up an account and lands on Your TVs', async ({ page }) => {
  // The public page at / opens sign-in from Entrar (public-page plan, QUMS-66).
  await page.goto('/');
  await page.getByRole('link', { name: 'Entrar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  const email = await signInWithGoogle(page);
  await expect(page.getByRole('heading', { name: 'Your TVs' })).toBeVisible();
  await expect(page.getByText('No TVs yet')).toBeVisible();
  expect(await claimsOf(email)).toMatchObject({ role: 'orgAdmin', org: expect.any(String) });
});

test('scanning the QR code of a TV with the camera adds it to the account', async ({ page }) => {
  const box = await seedBox(SEEDED_SCAN_CODE);
  await page.goto('/');
  const email = await signInWithGoogle(page);
  await page.getByRole('link', { name: 'Add a TV' }).first().click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();
  const claims = await claimsOf(email);
  expect(await deviceOrg(box.uid)).toBe(claims?.org);

  await page.getByRole('link', { name: 'Back to your TVs' }).click();
  const row = page.getByTestId('tv-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByText('Online')).toBeVisible();
});

test('a refused scan says why once and does not send the same code again', async ({ page }) => {
  // No box shows the code on the camera, so the server answers 404 for it.
  await page.goto('/');
  await signInWithGoogle(page);
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/pair')) sent.push(r.postData() ?? '');
  });
  await page.goto('/pair');
  await expect(page.getByText('No TV is showing that code')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible();
  // The camera is still on the code; a scanner left running would have sent it again by now.
  await page.waitForTimeout(3000);
  expect(sent).toHaveLength(1);
  await expect(page.getByText('Too many tries')).toHaveCount(0);
});

test('the camera stops when the person leaves the scan page', async ({ page }) => {
  await page.addInitScript(() => {
    const streams: MediaStream[] = [];
    (window as unknown as { __streams: MediaStream[] }).__streams = streams;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await real(c);
      streams.push(s);
      return s;
    };
  });
  await page.goto('/');
  await signInWithGoogle(page);
  await page.goto('/pair');
  await expect(page.getByLabel('Camera')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as never as { __streams: unknown[] }).__streams.length))
    .toBe(1);
  await page.getByRole('link', { name: 'Back to your TVs' }).click();
  await expect(page.getByRole('heading', { name: 'Your TVs' })).toBeVisible();
  const live = await page.evaluate(
    () =>
      (window as never as { __streams: MediaStream[] }).__streams.flatMap((s) =>
        s.getTracks().filter((t) => t.readyState === 'live'),
      ).length,
  );
  expect(live).toBe(0);
});

test('typing a code adds the TV, and a code no TV shows gets a plain message', async ({ page }) => {
  const box = await seedBox();
  await page.goto('/');
  await signInWithGoogle(page);
  await page.goto('/pair');
  await page.getByRole('button', { name: 'Type it instead' }).click();
  await page.getByLabel('TV code').fill('ZZZZZZ');
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByText('No TV is showing that code')).toBeVisible();

  // The TV shows its code as 3+3.
  await page
    .getByLabel('TV code')
    .fill(`${box.code.slice(0, 3)} ${box.code.slice(3)}`.toLowerCase());
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();
  expect(await deviceOrg(box.uid)).not.toBeNull();
});

test('Remove sends a TV back to its pairing screen', async ({ page }) => {
  const box = await seedBox();
  await page.goto('/pair/' + box.code);
  await signInWithGoogle(page);
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to your TVs' }).click();
  await expect(page.getByTestId('tv-row')).toHaveCount(1);

  await page.getByTestId('tv-row').getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByTestId('tv-row')).toHaveCount(0);
  expect(await deviceOrg(box.uid)).toBeNull();
});

// Source: QUMS-35 piece 3, a TV's Layout button writes its own screen and points the device at it.
test('Featured beside with a queue for a TV writes its own screen and points the TV at it', async ({
  page,
}) => {
  const box = await seedBox(undefined, 1013);
  await page.goto('/pair/' + box.code);
  const email = await signInWithGoogle(page);
  const siteId = await starterSiteOf(email);
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();

  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('Pharmacy');
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(2);

  await page.locator('nav').getByRole('link', { name: 'Your TVs' }).click();
  const row = page.getByTestId('tv-row');
  await expect(row.getByTestId('tv-layout')).toHaveText('Layout: Grid');
  await row.getByRole('button', { name: /^Layout of/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Featured beside' }).click();
  await dialog.getByLabel('Spotlight queue').click();
  await page.getByRole('option', { name: 'Queue 1' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByTestId('tv-layout')).toHaveText('Layout: Featured beside');

  const device = await deviceData(box.uid);
  expect(device.screenId).toBe(`scr_${box.uid}`);
  const screen = await screenOf(siteId, `scr_${box.uid}`);
  expect(screen).toMatchObject({
    template: 'featured_side',
    zones: { queues: { chime: true, featuredQueueId: expect.any(String) } },
  });

  // Remove deletes the TV's own screen with it.
  await row.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByTestId('tv-row')).toHaveCount(0);
  expect(await screenOf(siteId, `scr_${box.uid}`)).toEqual({});
});

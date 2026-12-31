/**
 * The captain's ask: a customer signs in with Google and adds a TV by pointing the portal's camera
 * at the QR code on it. Plus the task's other routes: typing a code, the phone's own camera link,
 * the TV list and Remove, and the camera staying on one route.
 */
import { expect, test } from '@playwright/test';
import { SEEDED_SCAN_CODE } from '../playwright.config';
import { claimsOf, deviceOrg, seedBox, signInWithGoogle } from './support';

test('first Google sign-in sets up an account and lands on Your TVs', async ({ page }) => {
  await page.goto('/');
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

  await page.getByLabel('TV code').fill(box.code.toLowerCase());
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

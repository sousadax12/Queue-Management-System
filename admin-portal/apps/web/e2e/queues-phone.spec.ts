/** Queues on a phone: the tab in the bottom bar and the full-screen form. */
import { devices, expect, test } from '@playwright/test';
import { signInWithGoogle } from './support';

test.use({ ...devices['Pixel 7'], channel: 'chromium' });

test('a customer opens Queues from the phone bar and adds a queue in the full-screen form', async ({
  page,
}) => {
  await page.goto('/');
  await signInWithGoogle(page, 'redirect');
  await page.locator('footer').getByRole('link', { name: 'Queues' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(1);

  await page.getByRole('button', { name: 'Add a queue' }).click();
  const form = page.getByRole('dialog');
  const box = await form.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 0) - 1);
  await page.getByLabel('Name').fill('Counter B');
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByTestId('queue-row').filter({ hasText: 'Counter B' })).toBeVisible();
});

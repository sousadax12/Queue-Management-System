/** /pair/<CODE> from a phone's own camera app: sign in (by redirect on a phone), then confirm. */
import { devices, expect, test } from '@playwright/test';
import { accountNameOf, deviceOrg, seedBox, signInWithGoogle } from './support';

test.use({ ...devices['Pixel 7'], channel: 'chromium' });

test('the link in a TV QR code signs in by redirect, names the account and adds the TV', async ({
  page,
}) => {
  const box = await seedBox();
  await page.goto(`/pair/${box.code}`);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  const email = await signInWithGoogle(page, 'redirect');
  await expect(page).toHaveURL(new RegExp(`/pair/${box.code}$`));
  await expect(
    page.getByRole('heading', {
      name: `Add this TV to ${await accountNameOf(email)}?`,
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();
  expect(await deviceOrg(box.uid)).not.toBeNull();
});

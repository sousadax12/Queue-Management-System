/** Task: a camera refusal lands on typing the code. */
import { expect, test } from '@playwright/test';
import { deviceOrg, seedBox, signInWithGoogle } from './support';

test('refusing the camera shows the typing form, and the typed code adds the TV', async ({
  page,
}) => {
  const box = await seedBox();
  await page.goto('/');
  await signInWithGoogle(page);
  await page.goto('/pair');
  await expect(page.getByText('The camera is off for this site')).toBeVisible();
  await page.getByLabel('TV code').fill(box.code);
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();
  expect(await deviceOrg(box.uid)).not.toBeNull();
});

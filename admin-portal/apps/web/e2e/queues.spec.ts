/** Queues page: a customer manages the queues of their starter site, and a TV of that site reads them. */
import { expect, test } from '@playwright/test';
import {
  claimsOf,
  setQueueNumber,
  queuesReadByTv,
  signInWithGoogle,
  starterSiteOf,
} from './support';

test('a customer lists, adds, edits, resets and deletes queues, and a TV reads them', async ({
  page,
}) => {
  await page.goto('/');
  const email = await signInWithGoogle(page);
  const siteId = await starterSiteOf(email);
  const orgId = (await claimsOf(email))?.org as string;

  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(page).toHaveURL(/\/queues$/);
  await expect(page.getByTestId('queue-row')).toHaveCount(1);
  await expect(page.getByText('Queue 1', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('Pharmacy');
  await page.getByRole('button', { name: 'Stethoscope' }).click();
  await page.getByRole('button', { name: 'Yellow', exact: true }).click();
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(2);
  const row = page.getByTestId('queue-row').filter({ hasText: 'Pharmacy' });
  await expect(row).toContainText('Sound on');

  // A TV of the site reads it with the chosen name, icon and colours (light background: black text).
  const read = await queuesReadByTv(siteId, orgId);
  expect(read.find((q) => q.name === 'Pharmacy')).toMatchObject({
    siteId,
    orgId,
    icon: 0xf0f1,
    backgroundColor: 0xfffab005,
    foregroundColor: 0xff000000,
    soundVolume: 1,
    number: 0,
  });

  // A name over 40 characters is refused.
  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('x'.repeat(41));
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByText('Use 40 characters or fewer')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  // A duplicate name is refused.
  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('pharmacy');
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByText('You already have a queue with this name')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await row.getByRole('button', { name: 'Edit Pharmacy' }).click();
  await page.getByLabel('Name').fill('Chemist');
  await page.getByRole('switch', { name: 'Sound' }).click({ force: true });
  await page.getByRole('button', { name: 'Save' }).click();
  const edited = page.getByTestId('queue-row').filter({ hasText: 'Chemist' });
  await expect(edited).toContainText('Sound off');

  // A TV moves the number; Reset writes it back to 0.
  await setQueueNumber(siteId, 'Chemist', 7);
  await expect(edited).toContainText('7');
  await edited.getByRole('button', { name: 'Edit Chemist' }).click();
  await expect(page.getByText('Now at 7')).toBeVisible();
  await page.getByRole('button', { name: 'Reset to 0' }).click();
  await expect(page.getByText('Now at 0')).toBeVisible();
  await expect(edited.getByTestId('queue-number')).toHaveText('0');

  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('operator TV using it goes back to choosing a queue')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(1);
  expect((await queuesReadByTv(siteId, orgId)).map((q) => q.name)).toEqual(['Queue 1']);
});

test('a customer searches all icons, picks the tooth and the queue doc holds 0xf5c9', async ({
  page,
}) => {
  await page.goto('/');
  const email = await signInWithGoogle(page);
  const siteId = await starterSiteOf(email);
  const orgId = (await claimsOf(email))?.org as string;

  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('Dentist');
  await page.getByRole('button', { name: 'More icons' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose an icon' });
  await picker.getByLabel('Search').fill('tooth');
  await picker.getByRole('button', { name: 'Tooth', exact: true }).click();
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByTestId('queue-row').filter({ hasText: 'Dentist' })).toBeVisible();

  const read = await queuesReadByTv(siteId, orgId);
  expect(read.find((q) => q.name === 'Dentist')?.icon).toBe(62921);
});

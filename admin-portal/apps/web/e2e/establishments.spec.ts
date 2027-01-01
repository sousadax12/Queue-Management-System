/**
 * Several establishments in one account: an admin adds one, pairs a TV into it by choosing it,
 * sees TVs and queues grouped by establishment, moves the TV, and invites a Manager to one only.
 */
import { expect, test } from '@playwright/test';
import {
  chooseGoogleAccount,
  deviceData,
  newEmail,
  screenOf,
  seedBox,
  signInWithGoogle,
  sitesDefaultScreen,
  sitesOf,
  starterSiteOf,
} from './support';

test('an admin adds an establishment, pairs and moves a TV, and invites a manager to it', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  const email = await signInWithGoogle(page);
  const firstSite = await starterSiteOf(email);

  // Establishments page: add one with a time zone, rename the first.
  await page.locator('nav').getByRole('link', { name: 'Establishments' }).click();
  await expect(page.getByTestId('establishment-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Add an establishment' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Lisbon shop');
  await page.getByRole('dialog').getByRole('combobox', { name: 'Time zone' }).fill('Europe/Lisbon');
  await page.getByRole('option', { name: 'Europe/Lisbon' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const lisbon = page.getByTestId('establishment-row').filter({ hasText: 'Lisbon shop' });
  await expect(lisbon).toContainText('Europe/Lisbon');
  await page
    .getByRole('button', { name: /^Rename / })
    .first()
    .click();
  await page.getByRole('dialog').getByLabel('Name').fill('Porto shop');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.getByTestId('establishment-row').filter({ hasText: 'Porto shop' }),
  ).toBeVisible();

  const sites = await sitesOf(email);
  const lisbonId = sites.find((s) => s.name === 'Lisbon shop')?.id as string;
  expect(sites).toHaveLength(2);
  const lisbonSite = await screenOf(lisbonId, (await sitesDefaultScreen(lisbonId)) ?? '');
  expect(lisbonSite).toMatchObject({ template: 'queues_only' });

  // Queues: grouped by establishment, and a name only has to be unique inside one.
  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(page.getByTestId('establishment-queues')).toHaveCount(2);
  await page.getByRole('button', { name: 'Add a queue' }).first().click();
  await page.getByRole('combobox', { name: 'Establishment' }).click();
  await page.getByRole('option', { name: 'Lisbon shop' }).click();
  await page.getByLabel('Name').fill('Queue 1');
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(
    page
      .getByTestId('establishment-queues')
      .filter({ hasText: 'Lisbon shop' })
      .getByTestId('queue-row'),
  ).toHaveCount(1);
  await page.getByRole('button', { name: 'Add a queue' }).first().click();
  await page.getByRole('combobox', { name: 'Establishment' }).click();
  await page.getByRole('option', { name: 'Lisbon shop' }).click();
  await page.getByLabel('Name').fill('queue 1');
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByText('You already have a queue with this name')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  // Add a TV asks which establishment, and puts the TV there.
  const box = await seedBox();
  await page.locator('nav').getByRole('link', { name: 'Add a TV' }).click();
  await page.getByRole('combobox', { name: 'Establishment' }).click();
  await page.getByRole('option', { name: 'Lisbon shop' }).click();
  await page.getByRole('button', { name: 'Type it instead' }).click();
  await page.getByLabel('TV code').fill(box.code);
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();
  expect(await deviceData(box.uid)).toMatchObject({ siteId: lisbonId });

  // Your TVs groups by establishment; Move puts the TV in the other one on its default screen.
  await page.getByRole('link', { name: 'Back to your TVs' }).click();
  const group = page.getByTestId('establishment-tvs').filter({ hasText: 'Lisbon shop' });
  await expect(group.getByTestId('tv-row')).toHaveCount(1);
  await group.getByRole('button', { name: /^Move / }).click();
  await page.getByRole('combobox', { name: 'Move to' }).click();
  await page.getByRole('option', { name: 'Porto shop' }).click();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(
    page.getByTestId('establishment-tvs').filter({ hasText: 'Porto shop' }).getByTestId('tv-row'),
  ).toHaveCount(1);
  expect(await deviceData(box.uid)).toMatchObject({ siteId: firstSite });

  // A manager invited to Lisbon only sees Lisbon's queues, not Porto's TV.
  const manager = newEmail();
  await page.locator('nav').getByRole('link', { name: 'People' }).click();
  await page.getByLabel('Email').fill(manager);
  await page.getByRole('combobox', { name: 'Establishments' }).click({ force: true });
  await page.getByRole('option', { name: 'Lisbon shop' }).click({ timeout: 5000 });
  await page.getByLabel('Email').click();
  await page.getByRole('button', { name: 'Invite', exact: true }).click();
  const row = page.getByTestId('invite-row').filter({ hasText: manager });
  await expect(row).toContainText('Lisbon shop');
  const link = await row.getByText(/\/invite\//).innerText();

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await chooseGoogleAccount(other, manager);
  await other.getByRole('button', { name: 'Accept' }).click();
  await expect(other.getByRole('heading', { name: 'Your TVs' })).toBeVisible();
  await expect(other.getByTestId('tv-row')).toHaveCount(0);
  await other.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(other.getByTestId('queue-row')).toHaveCount(1);
  await expect(other.getByText('Porto shop')).toHaveCount(0);

  // The admin gives that manager the second establishment; after signing in again they see both.
  await page.locator('nav').getByRole('link', { name: 'People' }).click();
  await page.getByRole('button', { name: `Change role of ${manager}` }).click();
  await expect(page.getByRole('dialog').getByText('Lisbon shop')).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('combobox', { name: 'Establishments' })
    .click({ force: true });
  await page.getByRole('option', { name: 'Porto shop' }).click();
  await page.getByRole('heading', { name: 'Change role' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('member-row').filter({ hasText: manager })).toContainText(
    'Porto shop',
  );
  const second = await (await browser.newContext()).newPage();
  await second.goto('/');
  await chooseGoogleAccount(second, manager);
  await second.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(second.getByTestId('establishment-queues')).toHaveCount(2);
});

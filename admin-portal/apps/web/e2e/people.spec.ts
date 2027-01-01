/**
 * Shared management: an admin invites another email, who signs in on the link, accepts and works
 * on the same TVs and queues until removed; and a person in two accounts switches between them.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  accountNameOf,
  chooseGoogleAccount,
  claimsOf,
  newEmail,
  seedPairedTv,
  signInWithGoogle,
  verifyEmail,
} from './support';

/** A second person's own browser, so both stay signed in. */
async function otherPerson(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

/** Invites `email` from the People page and returns the link the admin would share. */
async function invite(page: Page, email: string, role: 'Admin' | 'Manager'): Promise<string> {
  await page.locator('nav').getByRole('link', { name: 'People' }).click();
  // A malformed address is caught in the form, before the server sees it.
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByLabel('Email').press('Enter');
  await expect(page.getByText('Enter an email address')).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('combobox', { name: 'Role' }).click();
  await page.getByRole('option', { name: new RegExp(`^${role}`) }).click();
  await page.getByLabel('Email').press('Enter');
  await expect(page.getByText(`Invitation made for ${email}`)).toBeVisible();
  const row = page.getByTestId('invite-row').filter({ hasText: email });
  await expect(row).toContainText(role);
  const link = await row.getByText(/\/invite\//).innerText();
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:4173\/invite\/[A-Za-z0-9_-]{20,}$/);
  return link;
}

test('an admin invites a manager, who sees the same TVs and queues until removed', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  await seedPairedTv(await signInWithGoogle(page));
  await expect(page.getByTestId('tv-row')).toHaveCount(1);

  const manager = newEmail();
  const link = await invite(page, manager, 'Manager');

  // The link says who invites to what, before any sign-in.
  const other = await otherPerson(browser);
  await other.goto(link);
  await expect(other.getByText(/invited you to manage/)).toBeVisible();
  await expect(other.getByText(/as Manager/)).toBeVisible();

  // A first sign-in with Google on the link offers the invitation, and Accept switches to it.
  await chooseGoogleAccount(other, manager);
  await expect(other.getByRole('button', { name: 'Accept' })).toBeVisible();
  // Signing in elsewhere in the portal lists the waiting invitation instead of an account of their own.
  await other.goto('/');
  await expect(other.getByRole('heading', { name: 'You have been invited' })).toBeVisible();
  await other.goto(link);
  await other.getByRole('button', { name: 'Accept' }).click();
  await expect(other.getByRole('heading', { name: 'Your TVs' })).toBeVisible();
  await expect(other.getByTestId('tv-row')).toHaveCount(1);
  await other.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(other.getByText('Queue 1', { exact: true })).toBeVisible();

  // A manager adds queues for the establishment, and has no People page.
  await expect(other.locator('nav').getByRole('link', { name: 'People' })).toHaveCount(0);
  await other.getByRole('button', { name: 'Add a queue' }).click();
  await other.getByLabel('Name').fill('Counter 2');
  await other.getByRole('button', { name: 'Add queue' }).click();
  await expect(other.getByTestId('queue-row').filter({ hasText: 'Counter 2' })).toBeVisible();
  await other.goto('/people');
  await expect(other.getByRole('heading', { name: 'Your TVs' })).toBeVisible();

  // The admin sees the manager's queue and the manager in the member list.
  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(page.getByTestId('queue-row').filter({ hasText: 'Counter 2' })).toBeVisible();
  await page.locator('nav').getByRole('link', { name: 'People' }).click();
  const member = page.getByTestId('member-row').filter({ hasText: manager });
  await expect(member).toContainText('Manager');
  await expect(page.getByTestId('invite-row')).toHaveCount(0);

  // Removing them ends it: on the next load they are out.
  await member.getByRole('button', { name: `Remove ${manager}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(member).toHaveCount(0);
  // Once the server has cleared the claims, the next load is settled as signed out, or as an
  // account of their own (which starts empty): never the admin's TV or queue.
  await expect.poll(async () => (await claimsOf(manager))?.role).toBeFalsy();
  await other.reload();
  await expect(
    other
      .getByRole('heading', { name: /^(Sign in|No access)$/ })
      .or(other.getByRole('link', { name: 'Criar conta' }))
      .or(other.getByText('No TVs yet')),
  ).toBeVisible();
  await expect(other.getByTestId('tv-row')).toHaveCount(0);
  await expect(other.getByText('Queue 1', { exact: true })).toHaveCount(0);
});

test('a person in two accounts switches between them, and the last admin cannot leave', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  const adminEmail = await signInWithGoogle(page);
  await seedPairedTv(adminEmail);
  await expect(page.getByTestId('tv-row')).toHaveCount(1);
  const adminAccount = await accountNameOf(adminEmail);

  // The second person has an account of their own, with a queue the first account lacks.
  const other = await otherPerson(browser);
  await other.goto('/');
  const otherEmail = await signInWithGoogle(other);
  const otherAccount = await accountNameOf(otherEmail);
  await other.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await other.getByRole('button', { name: 'Add a queue' }).click();
  await other.getByLabel('Name').fill('Bakery');
  await other.getByRole('button', { name: 'Add queue' }).click();
  await expect(other.getByTestId('queue-row').filter({ hasText: 'Bakery' })).toBeVisible();

  await invite(page, otherEmail, 'Admin');
  // A person with an account already finds the invitation in the header menu when they load.
  await other.reload();
  await other.getByTestId('establishment').click();
  await other.getByRole('menuitem', { name: new RegExp(adminAccount) }).click();
  await other.getByRole('button', { name: 'Accept' }).click();
  await expect(other.getByTestId('establishment')).toContainText(adminAccount);
  await expect(other.getByTestId('tv-row')).toHaveCount(1);
  await other.locator('nav').getByRole('link', { name: 'People' }).click();
  await expect(other.getByTestId('member-row')).toHaveCount(2);

  // The header menu lists the other account; switching shows its queues and no TVs.
  await other.getByTestId('establishment').click();
  await other.getByRole('menuitem', { name: new RegExp(otherAccount) }).click();
  await expect(other.getByTestId('establishment')).toContainText(otherAccount);
  await expect(other.getByRole('heading', { name: 'Your TVs' })).toBeVisible();
  await expect(other.getByTestId('tv-row')).toHaveCount(0);
  await other.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(other.getByTestId('queue-row').filter({ hasText: 'Bakery' })).toBeVisible();

  // And back.
  await other.getByTestId('establishment').click();
  await other.getByRole('menuitem', { name: new RegExp(adminAccount) }).click();
  await expect(other.getByTestId('establishment')).toContainText(adminAccount);
  await expect(other.getByTestId('tv-row')).toHaveCount(1);

  // An admin renames the establishment: the header and the switcher follow.
  await other.getByTestId('establishment').click();
  await other.getByRole('menuitem', { name: 'Rename this establishment' }).click();
  await other.getByRole('dialog').getByLabel('Name').fill('Santos Pharmacy');
  await other.getByRole('button', { name: 'Save' }).click();
  await expect(other.getByTestId('establishment')).toContainText('Santos Pharmacy');

  // The first admin is now one of two; when the second leaves, the first is the last admin.
  await other.getByTestId('establishment').click();
  await other.getByRole('menuitem', { name: 'Leave this establishment' }).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  await expect(other.getByRole('link', { name: 'Criar conta' })).toBeVisible();

  await page.reload();
  await page.getByTestId('establishment').click();
  await page.getByRole('menuitem', { name: 'Leave this establishment' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByText(/you cannot leave/)).toBeVisible();
  await expect(page.getByTestId('establishment')).toContainText('Santos Pharmacy');
});

test('an invited address sets a password on the link, and another address is refused', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  await seedPairedTv(await signInWithGoogle(page));
  await expect(page.getByTestId('tv-row')).toHaveCount(1);
  const invited = newEmail();
  const link = await invite(page, invited, 'Manager');

  // Someone else signed in with Google presses Accept: the server refuses the address.
  const stranger = await otherPerson(browser);
  await stranger.goto(link);
  await chooseGoogleAccount(stranger, newEmail());
  await stranger.getByRole('button', { name: 'Accept' }).click();
  await expect(stranger.getByText('This invitation is for another email address')).toBeVisible();

  // The invited address has no Google account: it sets a password and verifies its email.
  const other = await otherPerson(browser);
  await other.goto(link);
  await other.getByLabel('Email').fill(invited);
  await other.getByLabel('Password', { exact: true }).fill('a-long-password');
  await other.getByRole('button', { name: 'Set a password' }).click();
  await expect(other.getByText(/We sent a verification link/)).toBeVisible();
  await verifyEmail(invited);
  await other.getByRole('button', { name: "I've verified" }).click();
  await expect(other.getByRole('button', { name: 'Accept' })).toBeVisible();
  // A verified password sign-in with no role is offered the invitation too.
  await other.goto('/');
  await expect(other.getByRole('heading', { name: 'You have been invited' })).toBeVisible();
  await other.goto(link);
  await other.getByRole('button', { name: 'Accept' }).click();
  await expect(other.getByRole('heading', { name: 'Your TVs' })).toBeVisible();
  await expect(other.getByTestId('tv-row')).toHaveCount(1);
});

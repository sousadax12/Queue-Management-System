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
  await page.getByRole('switch', { name: 'Sound', exact: true }).click({ force: true });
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

test('a customer sets a playlist, a file and a Shorts link, refuses http, clears it, and a TV reads each', async ({
  page,
}) => {
  await page.goto('/');
  const email = await signInWithGoogle(page);
  const siteId = await starterSiteOf(email);
  const orgId = (await claimsOf(email))?.org as string;
  const videoOf = async () => {
    const q = (await queuesReadByTv(siteId, orgId)).find((x) => x.name === 'Lobby');
    return { videoURL: q?.videoURL, videoVolume: q?.videoVolume };
  };

  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('Lobby');
  await page
    .getByLabel('Video link')
    .fill('https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
  await expect(page.getByText('YouTube playlist, in order, then again')).toBeVisible();
  await page.getByRole('button', { name: 'Add queue' }).click();
  const row = page.getByTestId('queue-row').filter({ hasText: 'Lobby' });
  await expect(row.getByRole('img', { name: 'Has a video' })).toBeVisible();
  expect(await videoOf()).toEqual({
    videoURL: 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf',
    videoVolume: 0,
  });

  // A file link with sound on.
  await row.getByRole('button', { name: 'Edit Lobby' }).click();
  await page.getByLabel('Video link').fill('https://cdn.example.com/loop.mp4');
  await expect(page.getByText('Video file, on repeat')).toBeVisible();
  await page.getByRole('switch', { name: 'Video sound' }).click({ force: true });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await videoOf()).toEqual({
    videoURL: 'https://cdn.example.com/loop.mp4',
    videoVolume: 1,
  });

  // Links TVs would not play are refused with their reason, and nothing is written.
  await row.getByRole('button', { name: 'Edit Lobby' }).click();
  const link = page.getByLabel('Video link');
  await link.fill('http://cdn.example.com/loop.mp4');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('TVs block http:// links')).toBeVisible();
  await link.fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('YouTube mix')).toBeVisible();
  await link.fill('loop.mp4');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('not a web link')).toBeVisible();
  await link.fill('https://www.youtube.com/watch?v=short');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('no video or playlist id')).toBeVisible();
  expect((await videoOf()).videoURL).toBe('https://cdn.example.com/loop.mp4');

  // A Shorts link is saved as a watch link.
  await link.fill('https://www.youtube.com/shorts/dQw4w9WgXcQ');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await videoOf()).videoURL).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

  // Clearing the link writes an empty videoURL and the glyph goes.
  await row.getByRole('button', { name: 'Edit Lobby' }).click();
  await page.getByLabel('Video link').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row.getByRole('img', { name: 'Has a video' })).toHaveCount(0);
  expect((await videoOf()).videoURL).toBe('');
});

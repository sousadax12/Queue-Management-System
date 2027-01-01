/**
 * Source: queue videos plan (piece 3), a TV whose app draws the video layouts is offered them, and the
 * Layout window says which queue's video plays.
 */
import { expect, test } from '@playwright/test';
import {
  deviceData,
  queueIdOf,
  screenOf,
  seedBox,
  seedPairedTv,
  setQueueVideo,
  signInWithGoogle,
  starterSiteOf,
} from './support';

const PLAYLIST = 'https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG';

test('Queues and video says which queue plays, with a link or without one, and saves the spotlight', async ({
  page,
}) => {
  const box = await seedBox(undefined, 1014);
  await page.goto('/pair/' + box.code);
  const email = await signInWithGoogle(page);
  const siteId = await starterSiteOf(email);
  await page.getByRole('button', { name: 'Add this TV' }).click();
  await expect(page.getByRole('heading', { name: 'TV added' })).toBeVisible();

  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('Pharmacy');
  await page.getByLabel('Video link').fill(PLAYLIST);
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(2);

  await page.locator('nav').getByRole('link', { name: 'Your TVs' }).click();
  const row = page.getByTestId('tv-row');
  await row.getByRole('button', { name: /^Layout of/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Queues and video' }).click();
  await expect(dialog.getByTestId('layout-preview-video')).toHaveCount(3);

  // Queue 1 has no link: the window says so and points at Queues.
  await dialog.getByLabel('Spotlight queue').click();
  await page.getByRole('option', { name: 'Queue 1' }).click();
  const note = dialog.getByTestId('layout-video-note');
  await expect(note).toContainText('Queue 1 has no video link');
  await expect(note.getByRole('link', { name: 'Set it on Queues' })).toBeVisible();

  // Pharmacy has a playlist.
  await dialog.getByLabel('Spotlight queue').click();
  await page.getByRole('option', { name: 'Pharmacy' }).click();
  await expect(note).toContainText(
    "Pharmacy's video plays: YouTube playlist, in order, then again",
  );
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByTestId('tv-layout')).toHaveText('Layout: Queues and video');

  const screen = await screenOf(siteId, `scr_${box.uid}`);
  expect(screen).toMatchObject({
    template: 'queues_video',
    zones: { queues: { chime: true, featuredQueueId: await queueIdOf(siteId, 'Pharmacy') } },
  });
  expect((await deviceData(box.uid)).screenId).toBe(`scr_${box.uid}`);
});

test('a TV on an app before the video layouts is not offered them', async ({ page }) => {
  await page.goto('/');
  await seedPairedTv(await signInWithGoogle(page), 1013);
  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(1);
  await page.locator('nav').getByRole('link', { name: 'Your TVs' }).click();
  await page
    .getByTestId('tv-row')
    .getByRole('button', { name: /^Layout of/ })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Featured beside' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Queues and video' })).toHaveCount(0);
});

test('the note does not call a refused saved link "no video" nor a plain link a video file', async ({
  page,
}) => {
  await page.goto('/');
  const email = await signInWithGoogle(page);
  await seedPairedTv(email, 1014);
  const siteId = await starterSiteOf(email);

  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await page.getByRole('button', { name: 'Add a queue' }).click();
  await page.getByLabel('Name').fill('Desk');
  await page.getByLabel('Video link').fill('https://cdn.example.com/stream');
  await page.getByRole('button', { name: 'Add queue' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(2);
  await setQueueVideo(siteId, 'Queue 1', 'http://old.example.com/loop.mp4');

  await page.locator('nav').getByRole('link', { name: 'Your TVs' }).click();
  await page
    .getByTestId('tv-row')
    .getByRole('button', { name: /^Layout of/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Queues and video' }).click();
  const note = dialog.getByTestId('layout-video-note');

  await dialog.getByLabel('Spotlight queue').click();
  await page.getByRole('option', { name: 'Queue 1' }).click();
  await expect(note).toContainText(
    "Queue 1's saved link does not play on TVs. TVs block http:// links",
  );
  await expect(note).not.toContainText('no video link');

  await dialog.getByLabel('Spotlight queue').click();
  await page.getByRole('option', { name: 'Desk' }).click();
  await expect(note).toContainText('Check it plays on a TV. Save and change it on Queues');
  await expect(note).not.toContainText('..');
});

// Source: queue videos plan, piece 3 (docs/design/2027-01-01-queue-videos.md): following the link to Queues saves an unsaved pick first.
test('Save and set it on Queues saves the pick, then opens Queues', async ({ page }) => {
  await page.goto('/');
  const email = await signInWithGoogle(page);
  const uid = await seedPairedTv(email, 1014);
  const siteId = await starterSiteOf(email);

  await page.locator('nav').getByRole('link', { name: 'Queues' }).click();
  await expect(page.getByTestId('queue-row')).toHaveCount(1);
  await page.locator('nav').getByRole('link', { name: 'Your TVs' }).click();
  await page
    .getByTestId('tv-row')
    .getByRole('button', { name: /^Layout of/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Queues and video' }).click();
  await dialog.getByRole('link', { name: 'Save and set it on Queues' }).click();

  await expect(page).toHaveURL(/\/queues$/);
  await expect(dialog).toBeHidden();
  expect(await screenOf(siteId, `scr_${uid}`)).toMatchObject({
    template: 'queues_video',
    zones: { queues: { featuredQueueId: await queueIdOf(siteId, 'Queue 1') } },
  });
});

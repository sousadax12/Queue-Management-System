import { expect, type Page } from '@playwright/test';
import { connect, createPairingCode, resolveTarget } from '@qms/contract/admin';
import { Timestamp } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';

const admin = connect(resolveTarget());

/** An unpaired box that has just reported in, and a code it is showing (the TV's side of pairing). */
export async function seedBox(code?: string): Promise<{ uid: string; code: string }> {
  const uid = `e2e-${randomUUID()}`;
  await admin.db.doc(`devices/${uid}`).set({
    info: {
      model: 'MiBOX',
      sdkInt: 30,
      appVersion: '0.6.0 (21)',
      appVersionCode: 21,
      heartbeatSec: 600,
      decoders: [],
      maxDisplay: '1920x1080',
      app: 'display',
    },
    status: {
      nowPlaying: null,
      cacheBytes: 0,
      freeBytes: 0,
      lastSyncAt: null,
      pendingItems: 0,
      lastError: null,
    },
    lastSeenAt: Timestamp.now(),
  });
  if (code !== undefined) await admin.db.doc(`pairingCodes/${code}`).delete();
  return { uid, code: await createPairingCode(admin.db, uid, code) };
}

export async function deviceOrg(uid: string): Promise<string | null> {
  const snap = await admin.db.doc(`devices/${uid}`).get();
  return (snap.get('orgId') as string | null | undefined) ?? null;
}

export async function claimsOf(email: string): Promise<Record<string, unknown> | undefined> {
  const user = await admin.auth.getUserByEmail(email);
  return user.customClaims;
}

/** Signs in with the Auth emulator's Google page, as a new Google account. Works for a popup and a redirect. */
export async function signInWithGoogle(page: Page): Promise<string> {
  const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
  const button = page.getByRole('button', { name: 'Continue with Google' });
  const popupOrNavigation = Promise.race([
    page.waitForEvent('popup').then((p) => p),
    page.waitForURL(/\/emulator\/auth\/handler/).then(() => page),
  ]);
  await button.click();
  const handler = await popupOrNavigation;
  // The emulator's page binds its buttons on load; an earlier click is lost.
  await handler.waitForLoadState('load');
  await handler.locator('#add-account-button').click();
  await handler.locator('#email-input').fill(email);
  await handler.locator('#sign-in').click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  return email;
}

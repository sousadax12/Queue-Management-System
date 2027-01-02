import { expect, type Page } from '@playwright/test';
import { connect, createPairingCode, resolveTarget } from '@qms/contract/admin';
import { Timestamp } from 'firebase-admin/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  getDocs,
  getFirestore,
  query,
  where,
} from 'firebase/firestore';
import { randomUUID } from 'node:crypto';

const admin = connect(resolveTarget());

/** An unpaired box that has just reported in, and a code it is showing (the TV's side of pairing). */
export async function seedBox(
  code?: string,
  appVersionCode = 21,
): Promise<{ uid: string; code: string }> {
  const uid = `e2e-${randomUUID()}`;
  await admin.db.doc(`devices/${uid}`).set({
    info: {
      model: 'MiBOX',
      sdkInt: 30,
      appVersion: `0.6.0 (${appVersionCode})`,
      appVersionCode,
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

/**
 * A TV already in the account of a signed-up customer, as pairing leaves it. The server limits
 * pairing tries per address, so the journeys that only need a TV in the account put one there.
 */
export async function seedPairedTv(email: string, appVersionCode?: number): Promise<string> {
  const { uid } = await seedBox(undefined, appVersionCode);
  await admin.db.doc(`devices/${uid}`).update({
    orgId: (await claimsOf(email))?.org,
    siteId: await starterSiteOf(email),
    name: 'Counter TV',
  });
  return uid;
}

export async function deviceOrg(uid: string): Promise<string | null> {
  const snap = await admin.db.doc(`devices/${uid}`).get();
  return (snap.get('orgId') as string | null | undefined) ?? null;
}

/** The name Firestore holds for the account of a signed-up customer. */
export async function accountNameOf(email: string): Promise<string> {
  const org = (await claimsOf(email))?.org as string;
  const snap = await admin.db.doc(`orgs/${org}`).get();
  return snap.get('name') as string;
}

/** What the verification email's link does: marks the password account's address as verified. */
export async function verifyEmail(email: string): Promise<void> {
  const user = await admin.auth.getUserByEmail(email);
  await admin.auth.updateUser(user.uid, { emailVerified: true });
}

export async function claimsOf(email: string): Promise<Record<string, unknown> | undefined> {
  const user = await admin.auth.getUserByEmail(email);
  return user.customClaims;
}

/**
 * Goes through the Auth emulator's Google page as `email`: in a popup (desktop) or by taking over
 * the page (phones). Fails when the portal uses the other one.
 */
export async function chooseGoogleAccount(
  page: Page,
  email: string,
  via: 'popup' | 'redirect' = 'popup',
): Promise<void> {
  const opened =
    via === 'popup'
      ? page.waitForEvent('popup', { timeout: 10_000 })
      : page.waitForURL(/\/emulator\/auth\/handler/, { timeout: 10_000 }).then(() => page);
  // A signed-out visitor at / sees the public page, whose Entrar opens the sign-in page.
  const enter = page.getByRole('link', { name: 'Entrar' }).first();
  const google = page.getByRole('button', { name: 'Continue with Google' });
  await enter.or(google).waitFor();
  if (await enter.isVisible()) await enter.click();
  await google.click();
  const handler = await opened;
  // The emulator's page binds its buttons on load; an earlier click is lost.
  await handler.waitForLoadState('load');
  await handler.locator('#add-account-button').click();
  await handler.locator('#email-input').fill(email);
  await handler.locator('#sign-in').click();
}

/** A new Google address for a test person. */
export const newEmail = () => `e2e-${randomUUID().slice(0, 8)}@example.com`;

/** Signs in with Google as a new account from the sign-in page, and waits for the portal. */
export async function signInWithGoogle(
  page: Page,
  via: 'popup' | 'redirect' = 'popup',
): Promise<string> {
  const email = newEmail();
  await chooseGoogleAccount(page, email, via);
  // On a phone Sign out sits in the closed menu, so the burger shows the portal has loaded.
  await expect(
    page
      .getByRole('button', { name: 'Sign out' })
      .or(page.getByRole('button', { name: 'Open the menu' })),
  ).toBeVisible();
  return email;
}

/** The site sign-up made for a customer. */
export async function starterSiteOf(email: string): Promise<string> {
  const org = (await claimsOf(email))?.org as string;
  const snap = await admin.db.doc(`orgs/${org}`).get();
  return snap.get('starterSiteId') as string;
}

/** What a TV of `siteId` reads: the display's own query, signed in anonymously like a paired box. */
export async function queuesReadByTv(
  siteId: string,
  orgId: string,
): Promise<Record<string, unknown>[]> {
  const app = initializeApp({ projectId: 'demo-qms', apiKey: 'demo-key' }, `tv-${randomUUID()}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, {
    disableWarnings: true,
  });
  const db = getFirestore(app);
  const [host = '', port = ''] = (process.env.FIRESTORE_EMULATOR_HOST ?? '').split(':');
  connectFirestoreEmulator(db, host, Number(port));
  try {
    const { user } = await signInAnonymously(auth);
    await admin.db.doc(`devices/${user.uid}`).set({ orgId, siteId, lastSeenAt: Timestamp.now() });
    const snap = await getDocs(query(collection(db, 'queues'), where('siteId', '==', siteId)));
    return snap.docs.map((d) => d.data());
  } finally {
    await deleteApp(app);
  }
}

/** What the operator TV does: sets a queue's number (the Admin SDK stands in for its write). */
export async function setQueueNumber(siteId: string, name: string, number: number): Promise<void> {
  const id = await queueIdOf(siteId, name);
  await admin.db.doc(`queues/${id}`).update({ number });
}

/** A link kept from before the portal's form, which the form would refuse (an admin write stands in). */
export async function setQueueVideo(siteId: string, name: string, videoURL: string): Promise<void> {
  const id = await queueIdOf(siteId, name);
  await admin.db.doc(`queues/${id}`).update({ videoURL });
}

/** The id of a queue of `siteId` by name. */
export async function queueIdOf(siteId: string, name: string): Promise<string> {
  const snap = await admin.db
    .collection('queues')
    .where('siteId', '==', siteId)
    .where('name', '==', name)
    .get();
  const [queue] = snap.docs;
  if (!queue) throw new Error(`no queue ${name}`);
  return queue.id;
}

/** A screen doc of a site, as the TV reads it. */
export async function screenOf(siteId: string, screenId: string): Promise<Record<string, unknown>> {
  const snap = await admin.db.doc(`sites/${siteId}/screens/${screenId}`).get();
  return snap.data() ?? {};
}

export async function deviceData(uid: string): Promise<Record<string, unknown>> {
  return (await admin.db.doc(`devices/${uid}`).get()).data() ?? {};
}

/** The establishments (sites) of a customer's account, by name. */
export async function sitesOf(email: string): Promise<{ id: string; name: string }[]> {
  const org = (await claimsOf(email))?.org as string;
  const snap = await admin.db.collection('sites').where('orgId', '==', org).get();
  return snap.docs.map((d) => ({ id: d.id, name: d.get('name') as string }));
}

export async function sitesDefaultScreen(siteId: string): Promise<string | null> {
  const snap = await admin.db.doc(`sites/${siteId}`).get();
  return (snap.get('defaultScreenId') as string | null | undefined) ?? null;
}

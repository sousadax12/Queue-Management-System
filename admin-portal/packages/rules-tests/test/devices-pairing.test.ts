import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { claimPairingCode } from '@qms/contract';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ORG_A,
  ORG_B,
  PAIRING_CODE,
  type Persona,
  type RulesEnv,
  SCREEN_A,
  SCREEN_B,
  SITE_A,
  SITE_B,
  TV_A,
  TV_B,
  TV_UNCLAIMED,
  UID,
  createRulesEnv,
  webClaimRunner,
} from './env.js';

let t: RulesEnv;
beforeAll(async () => {
  t = await createRulesEnv();
});
afterAll(async () => {
  await t.env.cleanup();
});
beforeEach(async () => {
  await t.reset();
});

const claim = (who: Persona, siteId: string, screenId: string, by: string) =>
  claimPairingCode(webClaimRunner(t.db(who)), { code: PAIRING_CODE, siteId, screenId, by });

const info = { model: 'Test box', sdkInt: 34, appVersion: '0.6.0 (21)', appVersionCode: 21 };

describe('TV box', () => {
  it('creates its own doc without assignment fields', async () => {
    const db = t.db('anonNoDevice');
    const me = `devices/${UID.anonNoDevice}`;
    await assertSucceeds(getDoc(doc(db, me)));
    await assertSucceeds(
      setDoc(doc(db, me), { info, status: { pendingItems: 0 }, lastSeenAt: serverTimestamp() }),
    );
    await assertSucceeds(updateDoc(doc(db, me), { lastSeenAt: serverTimestamp() }));
  });

  it.each([
    'orgId',
    'siteId',
    'screenId',
    'name',
    'identifyUntil',
    'accountName',
    'operatorBox',
    'updatedBy',
  ])('cannot create its doc with %s', async (field) => {
    const db = t.db('anonNoDevice');
    await assertFails(setDoc(doc(db, `devices/${UID.anonNoDevice}`), { info, [field]: 'x' }));
  });

  it("cannot create another uid's doc; staff cannot create device docs", async () => {
    await assertFails(setDoc(doc(t.db('anonNoDevice'), 'devices/someoneElse'), { info }));
    await assertFails(setDoc(doc(t.db('adminA'), `devices/${UID.adminA}`), { info }));
  });

  it('heartbeats, but cannot assign or rename itself', async () => {
    const db = t.db('tvA');
    await assertSucceeds(
      updateDoc(doc(db, `devices/${TV_A}`), {
        lastSeenAt: serverTimestamp(),
        'status.pendingItems': 1,
      }),
    );
    await assertFails(updateDoc(doc(db, `devices/${TV_A}`), { siteId: SITE_B }));
    await assertFails(updateDoc(doc(db, `devices/${TV_A}`), { name: 'x' }));
    await assertFails(
      updateDoc(doc(t.db('tvUnclaimed'), `devices/${TV_UNCLAIMED}`), { orgId: ORG_A }),
    );
  });

  it('reads its own doc only', async () => {
    await assertSucceeds(getDoc(doc(t.db('tvA'), `devices/${TV_A}`)));
    await assertFails(getDoc(doc(t.db('tvA'), `devices/${TV_B}`)));
    await assertFails(getDoc(doc(t.db('tvA'), `devices/${TV_UNCLAIMED}`)));
    await assertFails(getDocs(collection(t.db('tvA'), 'devices')));
  });

  it('cannot mark itself an operator box, and no staff role can either', async () => {
    await assertFails(updateDoc(doc(t.db('tvA'), `devices/${TV_A}`), { operatorBox: true }));
    for (const who of ['adminA', 'managerA', 'platform'] as const) {
      await assertFails(updateDoc(doc(t.db(who), `devices/${TV_A}`), { operatorBox: true }));
    }
  });

  // The TV names this account after pairing; only media-api may write it.
  it('cannot set the account name it shows, and no staff role can either', async () => {
    await assertFails(updateDoc(doc(t.db('tvA'), `devices/${TV_A}`), { accountName: 'x' }));
    for (const who of ['adminA', 'managerA', 'platform'] as const) {
      await assertFails(updateDoc(doc(t.db(who), `devices/${TV_A}`), { accountName: 'x' }));
    }
  });

  it('cannot delete its doc', async () => {
    await assertFails(deleteDoc(doc(t.db('tvA'), `devices/${TV_A}`)));
  });
});

describe('pairing codes', () => {
  const code = (uid: string) => ({
    uid,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 3_600_000),
  });

  it('a box creates a code for itself with the server time', async () => {
    const db = t.db('tvUnclaimed');
    await assertSucceeds(setDoc(doc(db, 'pairingCodes/ABCDEF'), code(TV_UNCLAIMED)));
    await assertFails(
      setDoc(doc(db, 'pairingCodes/ABCDEG'), {
        ...code(TV_UNCLAIMED),
        createdAt: Timestamp.fromMillis(Date.now() - 60_000),
      }),
    );
    await assertFails(setDoc(doc(db, 'pairingCodes/ABCDEH'), code(TV_A)));
    await assertFails(setDoc(doc(db, 'pairingCodes/ABCDEJ'), { ...code(TV_UNCLAIMED), x: 1 }));
    await assertFails(setDoc(doc(t.db('adminA'), 'pairingCodes/ABCDEK'), code(UID.adminA)));
  });

  it('set() on an existing code is denied: the collision signal (C4)', async () => {
    await assertFails(setDoc(doc(t.db('tvA'), `pairingCodes/${PAIRING_CODE}`), code(TV_A)));
  });

  // Sign-up makes every customer an org admin, so no browser may read a code.
  it('nobody in a browser reads a code: not boxes, not any role, not by list', async () => {
    const everyone = [
      'tvUnclaimed',
      'tvA',
      'platform',
      'adminA',
      'adminB',
      'managerA',
      'operatorA',
    ] as const;
    for (const who of everyone) {
      await assertFails(getDoc(doc(t.db(who), `pairingCodes/${PAIRING_CODE}`)));
      await assertFails(getDocs(collection(t.db(who), 'pairingCodes')));
    }
    await assertFails(getDoc(doc(t.db('unauthed'), `pairingCodes/${PAIRING_CODE}`)));
  });

  it('staff cannot overwrite or delete a code (only the box that made it can delete)', async () => {
    for (const who of ['platform', 'adminA', 'adminB', 'managerA'] as const) {
      await assertFails(deleteDoc(doc(t.db(who), `pairingCodes/${PAIRING_CODE}`)));
      await assertFails(updateDoc(doc(t.db(who), `pairingCodes/${PAIRING_CODE}`), { uid: TV_A }));
    }
  });

  it('the box deletes its own code; another box cannot', async () => {
    await assertFails(deleteDoc(doc(t.db('tvA'), `pairingCodes/${PAIRING_CODE}`)));
    await assertSucceeds(deleteDoc(doc(t.db('tvUnclaimed'), `pairingCodes/${PAIRING_CODE}`)));
  });
});

describe('claiming a box', () => {
  // The claim now runs in media-api (Admin SDK); a browser transaction can no longer read the code.
  it('a browser claim transaction is denied for every staff role, whatever the site', async () => {
    await assertFails(claim('adminA', SITE_A, SCREEN_A, UID.adminA));
    await assertFails(claim('platform', SITE_A, SCREEN_A, UID.platform));
    await assertFails(claim('managerA', SITE_A, SCREEN_A, UID.managerA));
    await assertFails(claim('operatorA', SITE_A, SCREEN_A, UID.operatorA));
    await assertFails(claim('adminA', SITE_B, SCREEN_B, UID.adminA));
  });

  it('org admins and managers cannot claim an unclaimed box by writing the device directly', async () => {
    const own = { orgId: ORG_A, siteId: SITE_A, screenId: SCREEN_A };
    for (const who of ['adminA', 'managerA', 'adminB'] as const) {
      await assertFails(updateDoc(doc(t.db(who), `devices/${TV_UNCLAIMED}`), own));
    }
  });

  it('a former owner cannot write back a box it unassigned (the TV limit stays with media-api)', async () => {
    const ref = doc(t.db('adminA'), `devices/${TV_A}`);
    await assertSucceeds(updateDoc(ref, { orgId: null, siteId: null, screenId: null }));
    await assertFails(getDoc(ref));
    await assertFails(updateDoc(ref, { orgId: ORG_A, siteId: SITE_A, screenId: SCREEN_A }));
  });

  it('a platform admin claims an unclaimed box into any site, but only into a site of the same org', async () => {
    const ref = doc(t.db('platform'), `devices/${TV_UNCLAIMED}`);
    // Labelled as org A but pointing at org B's site: would let the box read org B's data.
    await assertFails(updateDoc(ref, { orgId: ORG_A, siteId: SITE_B, screenId: SCREEN_B }));
    await assertFails(updateDoc(ref, { orgId: ORG_B, siteId: SITE_A, screenId: SCREEN_A }));
    // A screen of another site, even with its own site.
    await assertFails(updateDoc(ref, { orgId: ORG_A, siteId: SITE_A, screenId: SCREEN_B }));
    // A site that does not exist.
    await assertFails(updateDoc(ref, { orgId: ORG_A, siteId: 'site_ghost_1', screenId: null }));
    await assertSucceeds(updateDoc(ref, { orgId: ORG_A, siteId: SITE_A, screenId: SCREEN_A }));
  });

  it("org B cannot take, read or unassign org A's box (cross-org)", async () => {
    const db = t.db('adminB');
    const ref = doc(db, `devices/${TV_A}`);
    await assertFails(getDoc(ref));
    await assertFails(updateDoc(ref, { orgId: ORG_B, siteId: SITE_B, screenId: SCREEN_B }));
    await assertFails(updateDoc(ref, { orgId: null, siteId: null, screenId: null }));
    await assertFails(updateDoc(ref, { name: 'mine now' }));
  });

  it('org admins rename, identify, move within the org and unassign their boxes', async () => {
    const db = t.db('adminA');
    const ref = doc(db, `devices/${TV_A}`);
    await assertSucceeds(
      updateDoc(ref, { name: 'Box 3', identifyUntil: Timestamp.fromMillis(Date.now() + 60_000) }),
    );
    await assertSucceeds(updateDoc(ref, { screenId: 'scr_lobby_right_Vb8n' }));
    await assertSucceeds(updateDoc(ref, { siteId: null, screenId: null }));
    await assertSucceeds(updateDoc(ref, { orgId: null }));
  });

  it('only platform admins move boxes across orgs or delete them', async () => {
    const move = { orgId: ORG_B, siteId: SITE_B, screenId: SCREEN_B };
    await assertFails(updateDoc(doc(t.db('adminA'), `devices/${TV_A}`), move));
    await assertSucceeds(updateDoc(doc(t.db('platform'), `devices/${TV_A}`), move));
    await assertFails(deleteDoc(doc(t.db('adminB'), `devices/${TV_A}`)));
    await assertSucceeds(deleteDoc(doc(t.db('platform'), `devices/${TV_A}`)));
  });

  it('staff cannot touch the box-owned fields', async () => {
    await assertFails(updateDoc(doc(t.db('adminA'), `devices/${TV_A}`), { status: {} }));
    await assertFails(updateDoc(doc(t.db('adminA'), `devices/${TV_A}`), { lastSeenAt: null }));
  });
});

describe('fleet table', () => {
  it('org admins and managers list the boxes they manage only', async () => {
    const devices = (who: Persona) => collection(t.db(who), 'devices');
    const a = await assertSucceeds(getDocs(query(devices('adminA'), where('orgId', '==', ORG_A))));
    expect(a.docs.map((d) => d.id)).toEqual([TV_A]);
    await assertFails(getDocs(query(devices('adminA'), where('orgId', '==', ORG_B))));
    await assertFails(getDocs(devices('adminA')));
    await assertSucceeds(
      getDocs(
        query(devices('managerA'), where('orgId', '==', ORG_A), where('siteId', '==', SITE_A)),
      ),
    );
    await assertFails(getDocs(query(devices('managerA'), where('orgId', '==', ORG_A))));
    await assertFails(getDocs(query(devices('operatorA'), where('orgId', '==', ORG_A))));
    const all = await assertSucceeds(getDocs(devices('platform')));
    expect(all.size).toBe(3);
  });

  it('only platform admins get an unclaimed box by uid; nobody else gets a claimed box of another org', async () => {
    await assertSucceeds(getDoc(doc(t.db('platform'), `devices/${TV_UNCLAIMED}`)));
    await assertFails(getDoc(doc(t.db('adminB'), `devices/${TV_UNCLAIMED}`)));
    await assertFails(getDoc(doc(t.db('managerA'), `devices/${TV_UNCLAIMED}`)));
    await assertFails(getDoc(doc(t.db('operatorA'), `devices/${TV_UNCLAIMED}`)));
    await assertFails(getDoc(doc(t.db('adminB'), `devices/${TV_A}`)));
  });
});

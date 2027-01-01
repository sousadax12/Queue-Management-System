import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { QUEUE_DEFAULTS } from '@qms/contract';
import {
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
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  ORG_A,
  QUEUE_A,
  type RulesEnv,
  SITE_A,
  SITE_A2,
  SITE_B,
  TV_A,
  createRulesEnv,
} from './env.js';

// Source: task goal, "rules-tests included for a Manager of one establishment denied another".
// Org A holds two establishments: SITE_A (from the fixtures) and SITE_A2, with a queue and a TV each.
let t: RulesEnv;
const QUEUE_A2 = 'q_norte_1';
const TV_A2 = 'tvNorte01uidFFFFFFFFFFFFFF';

beforeAll(async () => {
  t = await createRulesEnv();
});
afterAll(async () => {
  await t.env.cleanup();
});
beforeEach(async () => {
  await t.reset();
  await t.admin(async (db) => {
    await setDoc(doc(db, `sites/${SITE_A2}`), { orgId: ORG_A, name: 'Porto Norte' });
    await setDoc(doc(db, `sites/${SITE_A2}/screens/scr_norte`), {
      orgId: ORG_A,
      name: 'Main screen',
      template: 'queues_only',
    });
    await setDoc(doc(db, `queues/${QUEUE_A2}`), {
      ...QUEUE_DEFAULTS,
      orgId: ORG_A,
      siteId: SITE_A2,
      name: 'Norte',
    });
    await setDoc(doc(db, `devices/${TV_A2}`), {
      orgId: ORG_A,
      siteId: SITE_A2,
      screenId: 'scr_norte',
      name: 'Norte TV',
    });
  });
});

const queue = (siteId: string) => ({
  ...QUEUE_DEFAULTS,
  orgId: ORG_A,
  siteId,
  name: 'New queue',
  updatedAt: serverTimestamp(),
  updatedBy: 'someone',
});

describe('a manager of one establishment is denied the account’s other one', () => {
  it('reads the site, its queues and its TVs only for their own establishment', async () => {
    const db = t.db('managerA');
    await assertSucceeds(getDoc(doc(db, `sites/${SITE_A}`)));
    await assertFails(getDoc(doc(db, `sites/${SITE_A2}`)));
    await assertSucceeds(getDoc(doc(db, `queues/${QUEUE_A}`)));
    await assertFails(getDoc(doc(db, `queues/${QUEUE_A2}`)));
    await assertFails(getDoc(doc(db, `devices/${TV_A2}`)));
    for (const name of ['queues', 'devices'] as const) {
      await assertSucceeds(
        getDocs(
          query(collection(db, name), where('orgId', '==', ORG_A), where('siteId', '==', SITE_A)),
        ),
      );
      await assertFails(
        getDocs(
          query(collection(db, name), where('orgId', '==', ORG_A), where('siteId', '==', SITE_A2)),
        ),
      );
      await assertFails(getDocs(query(collection(db, name), where('orgId', '==', ORG_A))));
    }
  });

  it('cannot write queues, screens or the name of the other establishment', async () => {
    const db = t.db('managerA');
    await assertFails(setDoc(doc(db, 'queues/q_new'), queue(SITE_A2)));
    await assertFails(updateDoc(doc(db, `queues/${QUEUE_A2}`), { name: 'Renamed' }));
    await assertFails(deleteDoc(doc(db, `queues/${QUEUE_A2}`)));
    await assertFails(updateDoc(doc(db, `sites/${SITE_A2}`), { name: 'Renamed' }));
    await assertFails(updateDoc(doc(db, `sites/${SITE_A2}/screens/scr_norte`), { name: 'x' }));
    await assertSucceeds(setDoc(doc(db, 'queues/q_new'), queue(SITE_A)));
  });

  it('cannot move a TV into the other establishment, nor pull one out of it', async () => {
    const db = t.db('managerA');
    await assertFails(
      updateDoc(doc(db, `devices/${TV_A}`), { siteId: SITE_A2, screenId: 'scr_norte' }),
    );
    await assertFails(
      updateDoc(doc(db, `devices/${TV_A2}`), { siteId: SITE_A, screenId: 'scr_lobby_left_Q2mz' }),
    );
  });

  it('cannot add an establishment', async () => {
    await assertFails(
      setDoc(doc(t.db('managerA'), 'sites/site_new'), { orgId: ORG_A, name: 'New' }),
    );
  });
});

describe('a manager of both establishments', () => {
  it('reads each one by naming it, and the account-wide query is still refused', async () => {
    const db = t.db('managerBoth');
    for (const name of ['queues', 'devices'] as const) {
      await assertSucceeds(
        getDocs(
          query(
            collection(db, name),
            where('orgId', '==', ORG_A),
            where('siteId', 'in', [SITE_A, SITE_A2]),
          ),
        ),
      );
      await assertFails(getDocs(query(collection(db, name), where('orgId', '==', ORG_A))));
    }
    await assertSucceeds(getDoc(doc(db, `sites/${SITE_A2}`)));
    await assertSucceeds(setDoc(doc(db, 'queues/q_new'), queue(SITE_A2)));
  });

  it('is still denied an establishment of another account', async () => {
    await assertFails(getDoc(doc(t.db('managerBoth'), `sites/${SITE_B}`)));
    await assertFails(setDoc(doc(t.db('managerBoth'), 'queues/q_new'), queue(SITE_B)));
  });
});

describe('an admin of the account', () => {
  it('adds an establishment of their account and lists them all', async () => {
    const db = t.db('adminA');
    await assertSucceeds(setDoc(doc(db, 'sites/site_new'), { orgId: ORG_A, name: 'New' }));
    const sites = await assertSucceeds(
      getDocs(query(collection(db, 'sites'), where('orgId', '==', ORG_A))),
    );
    if (sites.size !== 3) throw new Error(`expected 3 establishments, read ${sites.size}`);
  });

  it('renames any establishment of the account', async () => {
    await assertSucceeds(updateDoc(doc(t.db('adminA'), `sites/${SITE_A2}`), { name: 'Norte' }));
  });
});

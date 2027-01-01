import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  ORG_A,
  ORG_B,
  OUTSIDERS,
  type Persona,
  type RulesEnv,
  SITE_A,
  UID,
  createRulesEnv,
} from './env.js';

// QUMS-48 part people-server: "members readable by that member and the account's admins, invites
// by its admins; writes server-only".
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

const ADMIN_A_MEMBER = `members/${ORG_A}_${UID.adminA}`;
const OPERATOR_B_MEMBER = `members/${ORG_B}_${UID.operatorB}`;
const INVITE_A = 'invites/Zq3kV8mN1xT6wR0pYc5dHj2sLb9aEu4G';
const EVERYONE: Persona[] = [
  'platform',
  'adminA',
  'adminB',
  'managerA',
  'operatorA',
  'operatorB',
  'tvA',
  ...OUTSIDERS,
];

describe('members', () => {
  it('a member reads their own membership, and only theirs', async () => {
    await assertSucceeds(getDoc(doc(t.db('adminA'), ADMIN_A_MEMBER)));
    await assertSucceeds(getDoc(doc(t.db('operatorB'), OPERATOR_B_MEMBER)));
    await assertFails(getDoc(doc(t.db('operatorB'), ADMIN_A_MEMBER)));
    await assertFails(getDoc(doc(t.db('operatorA'), ADMIN_A_MEMBER)));
  });

  it('a member reads their membership in an account other than the one their claims name', async () => {
    await t.admin(async (db) => {
      await setDoc(doc(db, `members/${ORG_B}_${UID.adminA}`), {
        orgId: ORG_B,
        uid: UID.adminA,
        email: 'admin@lojas.example',
        displayName: null,
        role: 'manager',
        sites: ['site_lisboa_Wd2e'],
      });
    });
    await assertSucceeds(getDoc(doc(t.db('adminA'), `members/${ORG_B}_${UID.adminA}`)));
    await assertSucceeds(
      getDocs(query(collection(t.db('adminA'), 'members'), where('uid', '==', UID.adminA))),
    );
  });

  it('an account’s admin reads its members, and no other account’s', async () => {
    await assertSucceeds(
      getDocs(query(collection(t.db('adminA'), 'members'), where('orgId', '==', ORG_A))),
    );
    await assertFails(
      getDocs(query(collection(t.db('adminA'), 'members'), where('orgId', '==', ORG_B))),
    );
    await assertFails(getDoc(doc(t.db('adminA'), OPERATOR_B_MEMBER)));
    await assertSucceeds(getDoc(doc(t.db('adminB'), OPERATOR_B_MEMBER)));
    await assertSucceeds(getDoc(doc(t.db('platform'), OPERATOR_B_MEMBER)));
  });

  it('a manager reads only their own membership, not the account’s people', async () => {
    await t.admin(async (db) => {
      await setDoc(doc(db, `members/${ORG_A}_${UID.managerA}`), {
        orgId: ORG_A,
        uid: UID.managerA,
        email: 'm@x.test',
        displayName: null,
        role: 'manager',
        sites: [SITE_A],
      });
    });
    await assertSucceeds(getDoc(doc(t.db('managerA'), `members/${ORG_A}_${UID.managerA}`)));
    await assertFails(
      getDocs(query(collection(t.db('managerA'), 'members'), where('orgId', '==', ORG_A))),
    );
    await assertFails(getDoc(doc(t.db('managerA'), ADMIN_A_MEMBER)));
  });

  it.each(OUTSIDERS)('%s reads no membership', async (who) => {
    await assertFails(getDoc(doc(t.db(who), ADMIN_A_MEMBER)));
  });

  it.each(EVERYONE)('%s cannot write a membership', async (who) => {
    const db = t.db(who);
    await assertFails(
      setDoc(doc(db, `members/${ORG_A}_new`), {
        orgId: ORG_A,
        uid: 'new',
        email: 'n@x.test',
        displayName: null,
        role: 'orgAdmin',
        sites: [],
      }),
    );
    await assertFails(updateDoc(doc(db, ADMIN_A_MEMBER), { role: 'manager', sites: [SITE_A] }));
    await assertFails(deleteDoc(doc(db, ADMIN_A_MEMBER)));
  });
});

describe('invites', () => {
  it('the account’s admins read its invites, and platform admins read all', async () => {
    await assertSucceeds(getDoc(doc(t.db('adminA'), INVITE_A)));
    await assertSucceeds(
      getDocs(query(collection(t.db('adminA'), 'invites'), where('orgId', '==', ORG_A))),
    );
    await assertSucceeds(getDoc(doc(t.db('platform'), INVITE_A)));
  });

  it('another account’s admin, a manager, an operator and the invited person read nothing', async () => {
    for (const who of [
      'adminB',
      'managerA',
      'operatorA',
      'operatorB',
      'tvA',
      ...OUTSIDERS,
    ] as const) {
      await assertFails(getDoc(doc(t.db(who), INVITE_A)));
    }
    await assertFails(
      getDocs(query(collection(t.db('adminB'), 'invites'), where('orgId', '==', ORG_A))),
    );
  });

  it.each(EVERYONE)('%s cannot write an invite', async (who) => {
    const db = t.db(who);
    await assertFails(
      setDoc(doc(db, 'invites/forged'), {
        orgId: ORG_A,
        siteIds: [],
        email: 'n@x.test',
        role: 'orgAdmin',
        invitedBy: UID.adminA,
        status: 'pending',
      }),
    );
    await assertFails(updateDoc(doc(db, INVITE_A), { status: 'accepted' }));
    await assertFails(deleteDoc(doc(db, INVITE_A)));
  });
});

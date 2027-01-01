import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { memberSchema } from '../../src/index.js';
import { backfillMembers, fromFirestore, writeDocs } from '../../src/admin/index.js';
import { loadContractFixtures } from '../../src/fixtures.js';
import { auth, clearAuth, clearFirestore, close, db, runScript } from './helpers.js';

// QUMS-48 part people-server: "a membership per existing role claim; a site named 'Main site'
// takes its account's name". Santos is that shape: an org made by hand with operator sign-ins.
const ORG_A = 'org_lojas_7Hq2';
const SITE_A = 'site_porto_3fKq';

async function user(email: string, claims: Record<string, unknown>, name?: string) {
  const u = await auth.createUser({
    email,
    emailVerified: true,
    ...(name ? { displayName: name } : {}),
  });
  await auth.setCustomUserClaims(u.uid, claims);
  return u.uid;
}

const member = async (orgId: string, uid: string) =>
  (await db.doc(`members/${orgId}_${uid}`).get()).data();

beforeEach(async () => {
  await Promise.all([clearFirestore(), clearAuth()]);
  const fixtures = Object.fromEntries(
    Object.entries(loadContractFixtures()).filter(([p]) => !p.startsWith('members/')),
  );
  await writeDocs(db, fixtures);
  await db.doc(`sites/${SITE_A}`).update({ name: 'Main site' });
});
afterAll(close);

describe('backfillMembers (emulator)', () => {
  it('writes a membership per role claim and renames Main site to the account name', async () => {
    const admin = await user(
      'Owner@Santos.test',
      { role: 'orgAdmin', org: ORG_A, sites: [] },
      'Owner',
    );
    const op = await user('op@santos.test', { role: 'operator', org: ORG_A, sites: [SITE_A] });
    await user('root@x.test', { role: 'platformAdmin', org: null, sites: [] });
    await user('plain@x.test', {});

    const dry = await backfillMembers(auth, db);
    expect(dry.applied).toBe(false);
    expect(
      dry.members
        .filter((m) => m.action === 'create')
        .map((m) => m.uid)
        .sort(),
    ).toEqual([admin, op].sort());
    expect(await member(ORG_A, admin)).toBeUndefined();
    expect((await db.doc(`sites/${SITE_A}`).get()).get('name')).toBe('Main site');

    await backfillMembers(auth, db, { apply: true });
    expect(memberSchema.parse(fromFirestore(await member(ORG_A, admin)))).toMatchObject({
      orgId: ORG_A,
      uid: admin,
      email: 'owner@santos.test',
      displayName: 'Owner',
      role: 'orgAdmin',
      sites: [],
      addedBy: 'script:backfill:members',
    });
    expect(await member(ORG_A, op)).toMatchObject({ role: 'operator', sites: [SITE_A] });
    const orgName = (await db.doc(`orgs/${ORG_A}`).get()).get('name') as string;
    expect((await db.doc(`sites/${SITE_A}`).get()).get('name')).toBe(orgName);
  });

  it('changes nothing on a second run and never overwrites a membership', async () => {
    const admin = await user('a@santos.test', { role: 'orgAdmin', org: ORG_A, sites: [] });
    await backfillMembers(auth, db, { apply: true });
    await db.doc(`members/${ORG_A}_${admin}`).update({ role: 'manager', sites: [SITE_A] });
    const again = await backfillMembers(auth, db, { apply: true });
    expect(again.members).toMatchObject([{ action: 'exists' }]);
    expect(again.sites).toEqual([]);
    expect(await member(ORG_A, admin)).toMatchObject({ role: 'manager' });
  });

  it('skips a claim for an org that does not exist and a manager with no sites', async () => {
    await user('ghost@x.test', { role: 'orgAdmin', org: 'org_nowhere', sites: [] });
    await user('nosites@x.test', { role: 'manager', org: ORG_A, sites: [] });
    const r = await backfillMembers(auth, db, { apply: true });
    expect(r.members.map((m) => m.action)).toEqual(['skip', 'skip']);
    expect((await db.collection('members').get()).size).toBe(0);
  });

  it('leaves Main site alone when the account has two sites of that name', async () => {
    await db.doc('sites/site_second').set({ orgId: ORG_A, name: 'Main site' });
    const r = await backfillMembers(auth, db, { apply: true });
    expect(r.sites.map((s) => s.action)).toEqual(['skip', 'skip']);
    expect((await db.doc(`sites/${SITE_A}`).get()).get('name')).toBe('Main site');
  });

  it('refuses a production project without --production and runs as a script', async () => {
    const refused = await runScript('backfill-members.ts', ['--project', 'santos-1b6f6'], {
      env: { ...process.env, FIRESTORE_EMULATOR_HOST: '', FIREBASE_AUTH_EMULATOR_HOST: '' },
    });
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain('production project');

    const admin = await user('s@santos.test', { role: 'orgAdmin', org: ORG_A, sites: [] });
    const dry = await runScript('backfill-members.ts', []);
    expect(dry.code).toBe(0);
    expect(dry.stdout).toContain('DRY RUN');
    expect(dry.stdout).toContain(`create  members/${ORG_A}_${admin}`);
    expect(await member(ORG_A, admin)).toBeUndefined();
  });
});

import { FieldValue } from 'firebase-admin/firestore';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { screenSchema, userSchema } from '../../src/index.js';
import {
  GrantError,
  fromFirestore,
  grantOrgAdmin,
  starterScreenId,
  writeDocs,
} from '../../src/admin/index.js';
import { loadContractFixtures } from '../../src/fixtures.js';
import { auth, clearAuth, clearFirestore, close, db, runScript } from './helpers.js';

// QUMS-41: the hand-made Santos org has operators but no admin, no starterSiteId and no
// default screen. The clinica fixture org is the same shape; its site gets its default removed.
const ORG_A = 'org_lojas_7Hq2';
const SITE_A = 'site_porto_3fKq';
const ORG_B = 'org_clinica_K9xP';
const SITE_B = 'site_lisboa_Wd2e';
const DEVICE_A = 'tvPortoLeft01uidAAAAAAAAAA';
const DEVICE_B = 'tvLisboa01uidBBBBBBBBBBBBB';
const OWNER = 'owner@example.com';

const run = (...extra: string[]) =>
  runScript('grant-org-admin.ts', ['--email', OWNER, '--org', ORG_B, '--site', SITE_B, ...extra]);

const get = async (path: string) => (await db.doc(path).get()).data();

/** An account signed up by hand: verified, with claims of its own and one unrelated claim. */
async function createOwner(claims: Record<string, unknown>) {
  const user = await auth.createUser({ email: OWNER, password: 'pw-123456', emailVerified: true });
  await auth.setCustomUserClaims(user.uid, claims);
  return user.uid;
}

beforeEach(async () => {
  await Promise.all([clearFirestore(), clearAuth()]);
  await writeDocs(db, loadContractFixtures());
  await db.doc(`sites/${SITE_B}`).update({ defaultScreenId: null });
});
afterAll(close);

describe('grant-org-admin (emulator)', () => {
  it('makes an operator of the org its admin, with a starter site and a queues-only screen', async () => {
    const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B], beta: true });
    const r = await run();
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`orgAdmin of ${ORG_B}`);

    const user = await auth.getUser(uid);
    expect(user.customClaims).toEqual({ role: 'orgAdmin', org: ORG_B, sites: [], beta: true });
    expect(userSchema.parse(fromFirestore(await get(`users/${uid}`)))).toMatchObject({
      email: OWNER,
      role: 'orgAdmin',
      orgId: ORG_B,
      sites: [],
      updatedBy: 'script:grant-org-admin',
    });

    const org = await get(`orgs/${ORG_B}`);
    expect(org?.starterSiteId).toBe(SITE_B);
    expect(org).not.toHaveProperty('maxDevices');

    const screenId = starterScreenId(SITE_B);
    expect((await get(`sites/${SITE_B}`))?.defaultScreenId).toBe(screenId);
    const screen = screenSchema.parse(
      fromFirestore(await get(`sites/${SITE_B}/screens/${screenId}`)),
    );
    expect(screen).toMatchObject({
      orgId: ORG_B,
      template: 'queues_only',
      zones: { queues: { chime: true } },
    });
  });

  it('keeps an existing starter site and default screen, and sets maxDevices only when given', async () => {
    await createOwner({ role: 'operator', org: ORG_A, sites: [SITE_A] });
    await db.doc(`orgs/${ORG_A}`).update({ starterSiteId: 'site_other' });
    const screensBefore = (await db.collection(`sites/${SITE_A}/screens`).get()).size;
    const r = await runScript('grant-org-admin.ts', [
      '--email',
      OWNER,
      '--org',
      ORG_A,
      '--site',
      SITE_A,
      '--max-devices',
      '7',
    ]);
    expect(r.code).toBe(0);
    const org = await get(`orgs/${ORG_A}`);
    expect(org?.starterSiteId).toBe('site_other');
    expect(org?.maxDevices).toBe(7);
    expect((await get(`sites/${SITE_A}`))?.defaultScreenId).toBe('scr_lobby_left_Q2mz');
    expect((await db.collection(`sites/${SITE_A}/screens`).get()).size).toBe(screensBefore);
  });

  it('a second run rewrites no org, site or screen document', async () => {
    await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
    expect((await run()).code).toBe(0);
    const docs = () =>
      Promise.all([
        get(`orgs/${ORG_B}`),
        get(`sites/${SITE_B}`),
        get(`sites/${SITE_B}/screens/${starterScreenId(SITE_B)}`),
      ]);
    const before = await docs();
    const second = await run();
    expect(second.code).toBe(0);
    expect(second.stdout).not.toContain('create queues_only screen');
    expect(await docs()).toEqual(before);
  });

  it('marks an unverified email as verified, lists it in the dry run and writes it', async () => {
    const user = await auth.createUser({
      email: OWNER,
      password: 'pw-123456',
      emailVerified: false,
    });
    await auth.setCustomUserClaims(user.uid, { role: 'operator', org: ORG_B, sites: [SITE_B] });
    const dry = await run('--dry-run');
    expect(dry.stdout).toContain(`mark the email of ${OWNER} as verified`);
    expect((await auth.getUser(user.uid)).emailVerified).toBe(false);
    expect((await run()).code).toBe(0);
    expect((await auth.getUser(user.uid)).emailVerified).toBe(true);
  });

  it('--dry-run reports the steps and writes nothing', async () => {
    const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
    const r = await run('--dry-run');
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('Nothing was written.');
    expect(r.stdout).toContain(`create queues_only screen sites/${SITE_B}/screens/`);
    expect((await auth.getUser(uid)).customClaims).toMatchObject({ role: 'operator' });
    expect(await get(`users/${uid}`)).toBeUndefined();
    expect(await get(`orgs/${ORG_B}`)).not.toHaveProperty('starterSiteId');
    expect((await get(`sites/${SITE_B}`))?.defaultScreenId).toBeNull();
    expect(await get(`sites/${SITE_B}/screens/${starterScreenId(SITE_B)}`)).toBeUndefined();
  });

  describe('refusals write nothing', () => {
    const nothingWritten = async (uid: string | null) => {
      expect(await get(`orgs/${ORG_B}`)).not.toHaveProperty('starterSiteId');
      expect((await get(`sites/${SITE_B}`))?.defaultScreenId).toBeNull();
      if (uid !== null) {
        expect((await auth.getUser(uid)).customClaims).toMatchObject({ role: 'operator' });
        expect(await get(`users/${uid}`)).toBeUndefined();
      }
    };

    it('an org that does not exist', async () => {
      const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
      const r = await runScript('grant-org-admin.ts', [
        '--email',
        OWNER,
        '--org',
        'org_nope',
        '--site',
        SITE_B,
      ]);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('org_not_found');
      await nothingWritten(uid);
    });

    it('a site that does not exist', async () => {
      const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
      const r = await runScript('grant-org-admin.ts', [
        '--email',
        OWNER,
        '--org',
        ORG_B,
        '--site',
        'site_nope',
      ]);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('site_not_found');
      await nothingWritten(uid);
    });

    it('a site of another org', async () => {
      const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
      const r = await runScript('grant-org-admin.ts', [
        '--email',
        OWNER,
        '--org',
        ORG_B,
        '--site',
        SITE_A,
      ]);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('site_wrong_org');
      await nothingWritten(uid);
    });

    it('a suspended org, which pairing would refuse', async () => {
      const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
      await db.doc(`orgs/${ORG_B}`).update({ status: 'suspended' });
      const r = await run('--dry-run');
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('bad_doc');
      expect(r.stderr).toContain('status is suspended');
      await nothingWritten(uid);
    });

    it('a site that does not parse under the contract schema', async () => {
      const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
      await db.doc(`sites/${SITE_B}`).update({ timeZone: FieldValue.delete() });
      const r = await run();
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('bad_doc');
      expect(r.stderr).toContain(`sites/${SITE_B}`);
      await nothingWritten(uid);
    });

    it('an account that does not exist', async () => {
      const r = await run();
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('user_not_found');
      await nothingWritten(null);
    });

    it('a platform admin', async () => {
      const uid = await createOwner({ role: 'platformAdmin', org: null, sites: [] });
      const r = await run();
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('role_conflict');
      expect((await auth.getUser(uid)).customClaims?.role).toBe('platformAdmin');
      await nothingWritten(null);
    });

    it('the production project without --production', async () => {
      await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
      const { FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST, ...env } = process.env;
      expect([FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST]).not.toContain(undefined);
      const r = await runScript(
        'grant-org-admin.ts',
        ['--email', OWNER, '--org', ORG_B, '--site', SITE_B, '--project', 'santos-1b6f6'],
        { env },
      );
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('production');
    });
  });

  describe('an account that admins another org', () => {
    const other = async () => {
      const uid = await createOwner({ role: 'orgAdmin', org: ORG_A, sites: [] });
      await db.doc(`devices/${DEVICE_A}`).update({ operatorBox: true, accountName: 'Lojas' });
      return uid;
    };

    it('is refused without --leave-org, and its TVs stay paired', async () => {
      const uid = await other();
      const r = await run();
      expect(r.code).toBe(1);
      expect(r.stderr).toContain('--leave-org');
      expect((await auth.getUser(uid)).customClaims).toMatchObject({ org: ORG_A });
      expect((await get(`devices/${DEVICE_A}`))?.orgId).toBe(ORG_A);
    });

    it("with --leave-org moves it and sends only the old org's TVs back to pairing", async () => {
      const uid = await other();
      await db.doc(`sites/${SITE_A}/screens/scr_${DEVICE_A}`).set({ orgId: ORG_A });
      const deviceBBefore = await get(`devices/${DEVICE_B}`);
      const r = await run('--leave-org');
      expect(r.stderr).toBe('');
      expect(r.code).toBe(0);
      expect((await auth.getUser(uid)).customClaims).toEqual({
        role: 'orgAdmin',
        org: ORG_B,
        sites: [],
      });

      // The same unassigned state DELETE /api/devices/:uid leaves, screen of the box removed.
      expect(await get(`devices/${DEVICE_A}`)).toMatchObject({
        orgId: null,
        siteId: null,
        screenId: null,
        name: null,
        identifyUntil: null,
        updatedBy: 'script:grant-org-admin',
      });
      expect(await get(`devices/${DEVICE_A}`)).not.toHaveProperty('operatorBox');
      expect(await get(`devices/${DEVICE_A}`)).not.toHaveProperty('accountName');
      expect(await get(`sites/${SITE_A}/screens/scr_${DEVICE_A}`)).toBeUndefined();
      expect(await get(`devices/${DEVICE_B}`)).toEqual(deviceBBefore);
      expect((await get(`orgs/${ORG_A}`))?.name).toBe('Lojas Exemplo');
    });

    it('--dry-run with --leave-org lists the TVs and leaves them paired', async () => {
      await other();
      const r = await run('--leave-org', '--dry-run');
      expect(r.code).toBe(0);
      expect(r.stdout).toContain(`send 1 TV(s) of org ${ORG_A} back to pairing`);
      expect((await get(`devices/${DEVICE_A}`))?.orgId).toBe(ORG_A);
    });
  });

  it('a failure partway names what was written and leaves the claims alone', async () => {
    const uid = await createOwner({ role: 'operator', org: ORG_B, sites: [SITE_B] });
    const failing = new Proxy(db, {
      get(target, prop) {
        if (prop !== 'doc') return Reflect.get(target, prop, target) as unknown;
        return (path: string) => {
          const ref = target.doc(path);
          if (path !== `orgs/${ORG_B}`) return ref;
          return new Proxy(ref, {
            get: (r, p) =>
              p === 'update'
                ? () => Promise.reject(new Error('org write denied'))
                : (Reflect.get(r, p, r) as unknown),
          });
        };
      },
    });
    const err = await grantOrgAdmin(auth, failing, {
      email: OWNER,
      org: ORG_B,
      site: SITE_B,
      by: 'test',
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GrantError);
    expect((err as GrantError).code).toBe('partial_write');
    expect((err as GrantError).message).toContain('org write denied');
    expect((err as GrantError).message).toContain(`created screen ${starterScreenId(SITE_B)}`);
    expect((err as GrantError).message).toContain(`set defaultScreenId of site ${SITE_B}`);
    expect((err as GrantError).message).not.toContain('claims');
    expect((await auth.getUser(uid)).customClaims).toMatchObject({ role: 'operator' });
  });
});

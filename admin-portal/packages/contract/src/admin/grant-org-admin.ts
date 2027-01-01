import type { Auth, UserRecord } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { paths } from '../collections.js';
import { SERVER_TIMESTAMP } from '../encoding.js';
import { docIdSchema } from '../schemas/common.js';
import { orgSchema } from '../schemas/orgs.js';
import { screenSchema } from '../schemas/screens.js';
import { siteSchema } from '../schemas/sites.js';
import { type CustomClaims, userSchema } from '../schemas/users.js';
import { fromFirestore, toFirestore } from './codec.js';
import { GrantError } from './grant.js';

export interface GrantOrgAdminInput {
  email: string;
  org: string;
  /** The site new boxes pair into. Must belong to `org`. */
  site: string;
  /** Set on the org only when given; otherwise the org's limit stays as it is (none, if unset). */
  maxDevices?: number | undefined;
  /**
   * Let an account that already works for another org move to this one. When it admins that
   * org, that org's TVs go back to their pairing screen, as `DELETE /api/devices/:uid` does.
   */
  leaveOrg?: boolean | undefined;
  dryRun?: boolean | undefined;
  /** `updatedBy` on what the script writes. */
  by: string;
}

export interface GrantOrgAdminResult {
  uid: string;
  email: string;
  previousRole: string | null;
  previousOrg: string | null;
  claims: CustomClaims;
  /** Each change made, or (on a dry run) that would be made, in the order it is written. */
  steps: string[];
  /** The org's TVs sent back to pairing (their device uids). */
  unpairedDevices: string[];
  dryRun: boolean;
}

const inputSchema = z.strictObject({
  email: z.email(),
  org: docIdSchema,
  site: docIdSchema,
  maxDevices: z.number().int().nonnegative().optional(),
});

/** Doc id of the queues-only screen this script makes when the site has none. */
export const starterScreenId = (site: string) => `scr_${site}`;

async function findUser(auth: Auth, email: string): Promise<UserRecord> {
  try {
    return await auth.getUserByEmail(email);
  } catch (err) {
    if ((err as { code?: string }).code === 'auth/user-not-found') {
      throw new GrantError('user_not_found', `no Auth user with email ${email}`);
    }
    throw err;
  }
}

/**
 * Make an existing account the admin of an existing org, so the portal shows its TVs and its
 * boxes can pair: claims `{role: 'orgAdmin', org, sites: []}` (other claims kept) and the
 * `users/{uid}` mirror, the org's `starterSiteId` (only when it has none) and a queues-only
 * default screen for the site (only when it has none). `maxDevices` is written only when given.
 *
 * Everything is checked before anything is written. The writes then run in a fixed order, the
 * account's claims last, so a failure halfway leaves an account that is still what it was; the
 * error names what was already written and a re-run finishes the rest. Idempotent.
 */
export async function grantOrgAdmin(
  auth: Auth,
  db: Firestore,
  input: GrantOrgAdminInput,
): Promise<GrantOrgAdminResult> {
  const parsed = inputSchema.safeParse({
    email: input.email,
    org: input.org,
    site: input.site,
    maxDevices: input.maxDevices,
  });
  if (!parsed.success) {
    throw new GrantError('bad_input', z.prettifyError(parsed.error).replaceAll('\n', '; '));
  }
  const { email, org, site, maxDevices } = parsed.data;
  const dryRun = input.dryRun ?? false;

  const [orgSnap, siteSnap] = await Promise.all([
    db.doc(paths.org(org)).get(),
    db.doc(paths.site(site)).get(),
  ]);
  if (!orgSnap.exists) throw new GrantError('org_not_found', `no org ${org} (orgs/${org})`);
  if (!siteSnap.exists) throw new GrantError('site_not_found', `no site ${site} (sites/${site})`);
  const siteOrg: unknown = siteSnap.get('orgId');
  if (siteOrg !== org) {
    throw new GrantError(
      'site_wrong_org',
      `site ${site} belongs to org ${String(siteOrg)}, not ${org}`,
    );
  }

  const existing = await findUser(auth, email);
  const previous = existing.customClaims ?? {};
  const previousRole = typeof previous.role === 'string' ? previous.role : null;
  const previousOrg = typeof previous.org === 'string' ? previous.org : null;
  if (previousRole === 'platformAdmin') {
    throw new GrantError(
      'role_conflict',
      `${email} is platformAdmin; this script never demotes it`,
    );
  }
  const leaving = previousOrg !== null && previousOrg !== org;
  if (leaving && !input.leaveOrg) {
    throw new GrantError(
      'role_conflict',
      `${email} is ${previousRole ?? 'a member'} of org ${previousOrg}; moving it to ${org} needs --leave-org` +
        (previousRole === 'orgAdmin'
          ? ` (which also sends the TVs of ${previousOrg} back to pairing)`
          : ''),
    );
  }

  const devicesToUnpair =
    leaving && previousRole === 'orgAdmin'
      ? (await db.collection('devices').where('orgId', '==', previousOrg).get()).docs
      : [];

  const audit = { updatedAt: SERVER_TIMESTAMP, updatedBy: input.by };
  const orgPatch: Record<string, unknown> = {};
  if (orgSnap.get('starterSiteId') == null) orgPatch.starterSiteId = site;
  if (maxDevices !== undefined) orgPatch.maxDevices = maxDevices;
  const screenId = starterScreenId(site);
  const needsScreen = siteSnap.get('defaultScreenId') == null;

  // Pairing parses the org and the site with these schemas and needs an active org, so check
  // what they will be after this script, not only that the documents exist.
  const orgAfter = orgSchema.safeParse({
    ...(fromFirestore(orgSnap.data()) as object),
    ...orgPatch,
  });
  const siteAfter = siteSchema.safeParse({
    ...(fromFirestore(siteSnap.data()) as object),
    ...(needsScreen ? { defaultScreenId: screenId } : {}),
  });
  const docProblems = [
    ...(orgAfter.success
      ? orgAfter.data.status === 'active'
        ? []
        : [`orgs/${org}: status is ${orgAfter.data.status}, pairing needs active`]
      : [`orgs/${org}: ${z.prettifyError(orgAfter.error).replaceAll('\n', '; ')}`]),
    ...(siteAfter.success
      ? []
      : [`sites/${site}: ${z.prettifyError(siteAfter.error).replaceAll('\n', '; ')}`]),
  ];
  if (docProblems.length > 0) {
    throw new GrantError(
      'bad_doc',
      `pairing would still refuse this org or site: ${docProblems.join(' | ')}`,
    );
  }

  const claims: CustomClaims = { role: 'orgAdmin', org, sites: [] };
  const user = userSchema.parse({
    email,
    displayName: existing.displayName ?? null,
    role: 'orgAdmin',
    orgId: org,
    sites: [],
    ...audit,
  });

  const steps: string[] = [];
  if (devicesToUnpair.length > 0) {
    steps.push(
      `send ${devicesToUnpair.length} TV(s) of org ${String(previousOrg)} back to pairing`,
    );
  }
  if (needsScreen) {
    steps.push(`create queues_only screen sites/${site}/screens/${screenId}`);
    steps.push(`set defaultScreenId of site ${site} to ${screenId}`);
  }
  if (orgPatch.starterSiteId !== undefined)
    steps.push(`set starterSiteId of org ${org} to ${site}`);
  if (maxDevices !== undefined) steps.push(`set maxDevices of org ${org} to ${maxDevices}`);
  if (!existing.emailVerified) steps.push(`mark the email of ${email} as verified`);
  steps.push(`set claims of ${email} to orgAdmin of ${org}`);
  steps.push(`write the users/${existing.uid} mirror`);

  const result = {
    uid: existing.uid,
    email,
    previousRole,
    previousOrg,
    claims,
    unpairedDevices: devicesToUnpair.map((d) => d.id),
    dryRun,
  };
  if (dryRun) return { ...result, steps };

  const done: string[] = [];
  try {
    const unpairedAt = toFirestore(audit) as object;
    for (const device of devicesToUnpair) {
      const batch = db.batch();
      const deviceSite: unknown = device.get('siteId');
      if (typeof deviceSite === 'string' && deviceSite !== '') {
        batch.delete(db.doc(paths.screen(deviceSite, `scr_${device.id}`)));
      }
      batch.update(device.ref, {
        orgId: null,
        siteId: null,
        screenId: null,
        name: null,
        identifyUntil: null,
        accountName: FieldValue.delete(),
        operatorBox: FieldValue.delete(),
        ...unpairedAt,
      });
      await batch.commit();
    }
    if (devicesToUnpair.length > 0) done.push(steps[0] ?? '');

    if (needsScreen) {
      const screen = screenSchema.parse({
        orgId: org,
        name: 'Main screen',
        template: 'queues_only',
        zones: { queues: { chime: true } },
        maxVideoHeight: 1080,
        safeAreaPercent: 5,
        ...audit,
      });
      await db
        .doc(paths.screen(site, screenId))
        .set(toFirestore(screen) as Record<string, unknown>);
      done.push(`created screen ${screenId}`);
      await db
        .doc(paths.site(site))
        .update({ defaultScreenId: screenId, ...(toFirestore(audit) as object) });
      done.push(`set defaultScreenId of site ${site}`);
    }
    if (Object.keys(orgPatch).length > 0) {
      await db.doc(paths.org(org)).update({ ...orgPatch, ...(toFirestore(audit) as object) });
      done.push(`updated org ${org} (${Object.keys(orgPatch).join(', ')})`);
    }

    // The rules ignore an unverified account's role; whoever runs this vouches for the email.
    if (!existing.emailVerified) {
      await auth.updateUser(existing.uid, { emailVerified: true });
      done.push(`marked the email of ${email} as verified`);
    }
    await auth.setCustomUserClaims(existing.uid, { ...previous, ...claims });
    done.push(`set claims of ${email}`);
    await db.doc(paths.user(existing.uid)).set(toFirestore(user) as Record<string, unknown>);
    done.push(`wrote the users/${existing.uid} mirror`);
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new GrantError(
      'partial_write',
      `${why}. Written before the failure: ${done.length > 0 ? done.join('; ') : 'nothing'}`,
    );
  }
  return { ...result, steps };
}

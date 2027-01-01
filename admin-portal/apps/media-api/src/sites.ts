import { randomBytes } from 'node:crypto';
import { orgSchema, paths, siteSchema } from '@qms/contract';
import { fromFirestore, toFirestore } from '@qms/contract/admin';
import { z } from 'zod';
import { timeZoneSchema } from './account.js';
import type { Staff } from './auth.js';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';
import { buildSiteDocs } from './starter.js';

/** Establishments an account may hold; a membership lists at most 50 sites. */
export const MAX_SITES = 20;

export const siteRequestSchema = z.strictObject({
  name: z
    .string()
    .transform((n) => n.trim())
    .pipe(z.string().min(1).max(60)),
  timeZone: timeZoneSchema,
});

const write = (v: unknown) => toFirestore(v) as Record<string, unknown>;

/**
 * Adds an establishment to the admin's account: a site and its default screen, which shows every
 * queue of the site. Written together because the screen's rules need the site to exist already.
 */
export async function createSite(
  deps: Deps,
  staff: Staff,
  by: string,
  input: z.infer<typeof siteRequestSchema>,
): Promise<{ siteId: string; screenId: string }> {
  const { db } = deps;
  const orgSnap = await db.doc(paths.org(staff.orgId)).get();
  if (!orgSnap.exists) throw new ApiError(403, 'no_account', 'There is no account to add to');
  const org = orgSchema.parse(fromFirestore(orgSnap.data()));
  if (org.status !== 'active') {
    throw new ApiError(403, 'account_not_active', 'This account is suspended');
  }
  const owned = await db.collection('sites').where('orgId', '==', staff.orgId).get();
  if (owned.size >= MAX_SITES) {
    throw new ApiError(
      409,
      'too_many_sites',
      `An account holds at most ${MAX_SITES} establishments`,
    );
  }
  // A new establishment speaks the language of the first one.
  const starter = org.starterSiteId
    ? owned.docs.find((d) => d.id === org.starterSiteId)
    : undefined;
  const locale = starter ? siteSchema.parse(fromFirestore(starter.data())).locale : 'en';

  const tail = randomBytes(9).toString('hex');
  const siteId = `site_${tail}`;
  const screenId = `scr_${tail}`;
  const docs = buildSiteDocs({
    orgId: staff.orgId,
    screenId,
    name: input.name,
    timeZone: input.timeZone,
    locale,
    by,
  });
  const batch = db.batch();
  batch.create(db.doc(paths.site(siteId)), write(docs.site));
  batch.create(db.doc(paths.screen(siteId, screenId)), write(docs.screen));
  await batch.commit();
  return { siteId, screenId };
}

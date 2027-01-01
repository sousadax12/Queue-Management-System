import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { paths } from '../collections.js';
import { SERVER_TIMESTAMP } from '../encoding.js';
import { memberSchema } from '../schemas/members.js';
import { fromFirestore, toFirestore } from './codec.js';

export const BACKFILL_MEMBERS_BY = 'script:backfill:members';

/** The name sign-up gave starter sites before it used the account's name; the backfill renames those. */
export const DEFAULT_SITE_NAME = 'Main site';

export interface MemberBackfillOptions {
  /** Write. Default false: dry run. */
  apply?: boolean;
}

export type MemberBackfillAction = 'create' | 'exists' | 'skip';

export interface MemberBackfillEntry {
  uid: string;
  email: string | undefined;
  orgId: string | undefined;
  role: string | undefined;
  action: MemberBackfillAction;
  /** Why it is skipped. */
  reason?: string;
}

export interface SiteRenameEntry {
  siteId: string;
  orgId: string;
  from: string;
  to: string;
  action: 'rename' | 'skip';
  reason?: string;
}

export interface MemberBackfillReport {
  applied: boolean;
  members: MemberBackfillEntry[];
  sites: SiteRenameEntry[];
}

const ROLES_WITH_MEMBERSHIP = new Set(['orgAdmin', 'manager', 'operator']);

/**
 * One-off: a `members` doc for every Auth user whose custom claims already name a role in an
 * account, and the account's name on a site still called "Main site". Reads the Auth claims,
 * not the `users` mirror, because the claims are what the rules enforce. Dry run unless `apply`.
 * Never changes an existing membership, so it is safe to run again.
 */
export async function backfillMembers(
  auth: Auth,
  db: Firestore,
  opts: MemberBackfillOptions = {},
): Promise<MemberBackfillReport> {
  const apply = opts.apply ?? false;
  const orgNames = new Map<string, string>();
  for (const s of (await db.collection('orgs').get()).docs) {
    orgNames.set(s.id, String(s.get('name') ?? ''));
  }

  const members: MemberBackfillEntry[] = [];
  const writes: { path: string; data: Record<string, unknown> }[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) {
      const claims = user.customClaims ?? {};
      const role = typeof claims.role === 'string' ? claims.role : undefined;
      if (role === undefined || !ROLES_WITH_MEMBERSHIP.has(role)) continue;
      const orgId = typeof claims.org === 'string' ? claims.org : undefined;
      const base = { uid: user.uid, email: user.email, orgId, role };
      const skip = (reason: string): void => {
        members.push({ ...base, action: 'skip', reason });
      };
      if (orgId === undefined || !orgNames.has(orgId)) {
        skip(`org ${orgId ?? '-'} does not exist`);
        continue;
      }
      if (user.email === undefined) {
        skip('the account has no email');
        continue;
      }
      const doc = memberSchema.safeParse({
        orgId,
        uid: user.uid,
        email: user.email.toLowerCase(),
        displayName: user.displayName ?? null,
        role,
        sites: Array.isArray(claims.sites) ? claims.sites : [],
        addedAt: SERVER_TIMESTAMP,
        addedBy: BACKFILL_MEMBERS_BY,
      });
      if (!doc.success) {
        skip(doc.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
        continue;
      }
      const path = paths.member(orgId, user.uid);
      if ((await db.doc(path).get()).exists) {
        members.push({ ...base, action: 'exists' });
        continue;
      }
      members.push({ ...base, action: 'create' });
      writes.push({ path, data: toFirestore(doc.data) as Record<string, unknown> });
    }
    pageToken = page.pageToken;
  } while (pageToken !== undefined);

  const sites: SiteRenameEntry[] = [];
  const renames: { siteId: string; to: string }[] = [];
  const mainSites = (
    await db.collection('sites').where('name', '==', DEFAULT_SITE_NAME).get()
  ).docs.map((s) => ({ id: s.id, orgId: String(fromFirestore(s.get('orgId'))) }));
  for (const site of mainSites) {
    const to = orgNames.get(site.orgId)?.trim() ?? '';
    const base = { siteId: site.id, orgId: site.orgId, from: DEFAULT_SITE_NAME, to };
    if (to === '') {
      sites.push({ ...base, action: 'skip', reason: 'the account has no name' });
    } else if (mainSites.filter((s) => s.orgId === site.orgId).length > 1) {
      sites.push({ ...base, action: 'skip', reason: 'the account has several sites named this' });
    } else {
      sites.push({ ...base, action: 'rename' });
      renames.push({ siteId: site.id, to });
    }
  }

  if (apply) {
    for (const w of writes) await db.doc(w.path).create(w.data);
    for (const r of renames) {
      await db.doc(paths.site(r.siteId)).update({
        name: r.to,
        ...(toFirestore({ updatedAt: SERVER_TIMESTAMP, updatedBy: BACKFILL_MEMBERS_BY }) as object),
      });
    }
  }
  return { applied: apply, members, sites };
}

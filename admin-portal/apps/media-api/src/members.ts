import {
  type MemberDoc,
  docIdSchema,
  memberRoleSchema,
  memberSchema,
  paths,
  siteSchema,
} from '@qms/contract';
import { fromFirestore } from '@qms/contract/admin';
import { z } from 'zod';
import type { Staff } from './auth.js';
import { activeOfMember, membershipsOf, readMember, setActive } from './claims.js';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';

export const memberPatchSchema = z
  .strictObject({
    role: memberRoleSchema.optional(),
    sites: z.array(docIdSchema).max(50).optional(),
  })
  .refine((p) => p.role !== undefined || p.sites !== undefined, 'Nothing to change');

const LAST_ADMIN = 'An account always keeps at least one admin';

async function adminCount(deps: Deps, t: FirebaseFirestore.Transaction, orgId: string) {
  const admins = await t.get(
    deps.db.collection('members').where('orgId', '==', orgId).where('role', '==', 'orgAdmin'),
  );
  return admins.size;
}

/** Where a person's claims point after the membership they were using is gone or changed. */
async function repoint(deps: Deps, uid: string, orgId: string, now: MemberDoc | null) {
  const user = await deps.auth.getUser(uid);
  if (user.customClaims?.org !== orgId) return;
  const next = now ?? (await membershipsOf(deps, uid)).find((m) => m.orgId !== orgId) ?? null;
  await setActive(deps, uid, next === null ? null : activeOfMember(next));
}

export async function changeMember(
  deps: Deps,
  staff: Staff,
  uid: string,
  patch: z.infer<typeof memberPatchSchema>,
): Promise<MemberDoc> {
  const { db } = deps;
  const ref = db.doc(paths.member(staff.orgId, uid));
  const updated = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) throw new ApiError(404, 'member_not_found', 'No such person in this account');
    const current = readMember(snap.data());
    const role = patch.role ?? current.role;
    const sites = role === 'orgAdmin' ? [] : (patch.sites ?? current.sites);
    if (role !== 'orgAdmin' && sites.length === 0) {
      throw new ApiError(400, 'sites_required', 'Choose the establishments they look after');
    }
    for (const id of sites) {
      const site = await t.get(db.doc(paths.site(id)));
      const parsed = site.exists ? siteSchema.safeParse(fromFirestore(site.data())) : null;
      if (!parsed?.success || parsed.data.orgId !== staff.orgId) {
        throw new ApiError(400, 'site_not_found', 'That establishment is not in your account');
      }
    }
    if (
      current.role === 'orgAdmin' &&
      role !== 'orgAdmin' &&
      (await adminCount(deps, t, staff.orgId)) <= 1
    ) {
      throw new ApiError(409, 'last_admin', LAST_ADMIN);
    }
    const next = memberSchema.parse({ ...current, role, sites });
    t.update(ref, { role, sites });
    return next;
  });
  await repoint(deps, uid, staff.orgId, updated);
  // The change reaches the rules only with a new token; revoking makes the old role stop at once.
  await deps.auth.revokeRefreshTokens(uid);
  return updated;
}

/** Removes a person from the account: by an admin, or the person leaving. */
export async function removeMember(deps: Deps, orgId: string, uid: string): Promise<void> {
  const { db } = deps;
  const ref = db.doc(paths.member(orgId, uid));
  await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) throw new ApiError(404, 'member_not_found', 'No such person in this account');
    if (snap.get('role') === 'orgAdmin' && (await adminCount(deps, t, orgId)) <= 1) {
      throw new ApiError(409, 'last_admin', LAST_ADMIN);
    }
    t.delete(ref);
  });
  await repoint(deps, uid, orgId, null);
  await deps.auth.revokeRefreshTokens(uid);
}

export const toResponse = (m: MemberDoc) => ({
  orgId: m.orgId,
  uid: m.uid,
  email: m.email,
  role: m.role,
  sites: m.sites,
});

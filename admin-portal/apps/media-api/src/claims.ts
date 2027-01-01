import {
  type CustomClaims,
  type MemberDoc,
  type MemberRole,
  SERVER_TIMESTAMP,
  isEncodedTimestamp,
  memberSchema,
  paths,
  timestampToMillis,
  userSchema,
} from '@qms/contract';
import { fromFirestore, toFirestore } from '@qms/contract/admin';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';

export interface Active {
  orgId: string;
  role: MemberRole;
  sites: string[];
}

const write = (v: unknown) => toFirestore(v) as Record<string, unknown>;

export const lower = (email: string | undefined): string => (email ?? '').trim().toLowerCase();

/** A membership doc as the contract reads it; a doc that does not parse is a server fault. */
export function readMember(data: unknown): MemberDoc {
  return memberSchema.parse(fromFirestore(data));
}

export const activeOfMember = (m: MemberDoc): Active => ({
  orgId: m.orgId,
  role: m.role,
  sites: m.sites,
});

/** Every membership of a person, oldest first. */
export async function membershipsOf(deps: Deps, uid: string): Promise<MemberDoc[]> {
  const snap = await deps.db.collection('members').where('uid', '==', uid).get();
  const millis = (m: MemberDoc) =>
    isEncodedTimestamp(m.addedAt) ? timestampToMillis(m.addedAt) : 0;
  return snap.docs.map((d) => readMember(d.data())).sort((a, b) => millis(a) - millis(b));
}

/**
 * Makes `active` the membership in use: the custom claims `{role, org, sites}` (every other
 * claim kept) and the `users/{uid}` mirror. Null clears both. A platform admin has no
 * membership, so their claims are never replaced.
 */
export async function setActive(deps: Deps, uid: string, active: Active | null): Promise<void> {
  const { auth, db } = deps;
  const user = await auth.getUser(uid);
  const current: Record<string, unknown> = user.customClaims ?? {};
  const oldRole = current.role;
  const others = Object.fromEntries(
    Object.entries(current).filter(([k]) => !['role', 'org', 'sites'].includes(k)),
  );
  if (oldRole === 'platformAdmin') {
    throw new ApiError(409, 'platform_admin', 'A platform admin has no account to switch to');
  }
  if (active === null) {
    await auth.setCustomUserClaims(uid, Object.keys(others).length > 0 ? others : null);
    await db.doc(paths.user(uid)).delete();
    return;
  }
  const claims: CustomClaims = { role: active.role, org: active.orgId, sites: active.sites };
  await auth.setCustomUserClaims(uid, { ...others, ...claims });
  const mirror = userSchema.parse({
    email: user.email,
    displayName: user.displayName ?? null,
    role: active.role,
    orgId: active.orgId,
    sites: active.sites,
    updatedAt: SERVER_TIMESTAMP,
    updatedBy: uid,
  });
  await db.doc(paths.user(uid)).set(write(mirror));
}

/**
 * A person whose role claim predates memberships (the backfill has not run) would lose their
 * account when the claims move to another one, so their current claim is written as a
 * membership first.
 */
export async function keepLegacyClaim(deps: Deps, uid: string, email: string): Promise<void> {
  const user = await deps.auth.getUser(uid);
  const { role, org, sites } = (user.customClaims ?? {}) as {
    role?: unknown;
    org?: unknown;
    sites?: unknown;
  };
  if (role !== 'orgAdmin' && role !== 'manager' && role !== 'operator') return;
  if (typeof org !== 'string' || org === '') return;
  const ref = deps.db.doc(paths.member(org, uid));
  if ((await ref.get()).exists) return;
  const doc = memberSchema.safeParse({
    orgId: org,
    uid,
    email: lower(email),
    displayName: user.displayName ?? null,
    role,
    sites: Array.isArray(sites) ? sites : [],
    addedAt: SERVER_TIMESTAMP,
    addedBy: 'system:legacy-claim',
  });
  if (!doc.success) {
    throw new ApiError(
      409,
      'legacy_claim_invalid',
      'Your current account cannot be kept as a membership. Ask support before joining another',
    );
  }
  await ref.create(write(doc.data));
}

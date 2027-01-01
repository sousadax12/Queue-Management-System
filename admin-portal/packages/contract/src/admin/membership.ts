import type { Firestore } from 'firebase-admin/firestore';
import { paths } from '../collections.js';
import { SERVER_TIMESTAMP } from '../encoding.js';
import { type MemberRole, memberSchema } from '../schemas/members.js';
import { toFirestore } from './codec.js';

/**
 * Writes `members/{orgId}_{uid}` for an account a script just gave a role, so the person shows
 * in the account's people: a new membership, or the role and sites of the existing one
 * (`addedAt` and `addedBy` stay). Email is stored lowercased, as the invites compare it.
 */
export async function writeMembership(
  db: Firestore,
  m: {
    orgId: string;
    uid: string;
    email: string;
    displayName: string | null;
    role: MemberRole;
    sites: string[];
    by: string;
  },
): Promise<void> {
  const ref = db.doc(paths.member(m.orgId, m.uid));
  const doc = memberSchema.parse({
    orgId: m.orgId,
    uid: m.uid,
    email: m.email.toLowerCase(),
    displayName: m.displayName,
    role: m.role,
    sites: m.sites,
    addedAt: SERVER_TIMESTAMP,
    addedBy: m.by,
  });
  if ((await ref.get()).exists) await ref.update({ role: doc.role, sites: doc.sites });
  else await ref.create(toFirestore(doc) as Record<string, unknown>);
}

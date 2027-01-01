import { orgSchema, paths } from '@qms/contract';
import { fromFirestore } from '@qms/contract/admin';
import { type Active, activeOfMember, membershipsOf, setActive } from './claims.js';
import type { Caller } from './auth.js';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';
import { expiresIso, pendingInvitesFor } from './invites.js';

async function orgName(deps: Deps, orgId: string): Promise<string> {
  const snap = await deps.db.doc(paths.org(orgId)).get();
  return snap.exists ? orgSchema.parse(fromFirestore(snap.data())).name : orgId;
}

/** The signed-in person: the account in use, every account they belong to, and invites waiting. */
export async function describeMe(deps: Deps, caller: Caller) {
  const { role, org, sites } = caller.token as { role?: unknown; org?: unknown; sites?: unknown };
  const memberships = await membershipsOf(deps, caller.uid);
  const invites = await pendingInvitesFor(deps, caller.token.email ?? '');
  return {
    uid: caller.uid,
    email: caller.token.email ?? null,
    active:
      typeof role === 'string' && typeof org === 'string'
        ? { orgId: org, role, sites: Array.isArray(sites) ? (sites as string[]) : [] }
        : null,
    memberships: await Promise.all(
      memberships.map(async (m) => ({
        orgId: m.orgId,
        accountName: await orgName(deps, m.orgId),
        role: m.role,
        sites: m.sites,
      })),
    ),
    invites: await Promise.all(
      invites.map(async ({ id, doc }) => ({
        id,
        orgId: doc.orgId,
        accountName: await orgName(deps, doc.orgId),
        role: doc.role,
        expiresAt: expiresIso(doc),
      })),
    ),
  };
}

/** Makes one of the person's memberships the one their claims describe. */
export async function switchActive(deps: Deps, caller: Caller, orgId: string): Promise<Active> {
  if (deps.config.accounts === 'one') {
    throw new ApiError(409, 'single_account', 'This service gives each person one account');
  }
  const member = (await membershipsOf(deps, caller.uid)).find((m) => m.orgId === orgId);
  if (!member) throw new ApiError(403, 'not_a_member', 'You are not in that account');
  const active = activeOfMember(member);
  await setActive(deps, caller.uid, active);
  return active;
}

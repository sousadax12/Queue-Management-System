import { randomBytes } from 'node:crypto';
import {
  type InviteDoc,
  INVITE_VALID_MS,
  type InviteRole,
  docIdSchema,
  inviteRoleSchema,
  inviteSchema,
  memberId,
  memberSchema,
  orgSchema,
  paths,
  siteSchema,
  SERVER_TIMESTAMP,
  timestampToMillis,
  ts,
} from '@qms/contract';
import { fromFirestore, toFirestore } from '@qms/contract/admin';
import { z } from 'zod';
import type { Caller, Staff } from './auth.js';
import {
  type Active,
  activeOfMember,
  keepLegacyClaim,
  lower,
  membershipsOf,
  setActive,
} from './claims.js';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';

const write = (v: unknown) => toFirestore(v) as Record<string, unknown>;

/** Ids are the link token: 192 random bits, URL-safe. */
export const INVITE_ID = /^[A-Za-z0-9_-]{32}$/;
const newInviteId = () => randomBytes(24).toString('base64url');

export const inviteRequestSchema = z.strictObject({
  email: z
    .string()
    .max(254)
    .transform((e) => lower(e))
    .pipe(z.email()),
  role: inviteRoleSchema.optional(),
  siteIds: z.array(docIdSchema).max(50).optional(),
});

export interface InviteSummary {
  id: string;
  orgId: string;
  role: InviteRole;
  siteIds: string[];
  email: string;
  status: string;
  expiresAt: string;
}

export const expiresIso = (i: InviteDoc): string => new Date(expiresMs(i)).toISOString();

const expiresMs = (i: InviteDoc): number => timestampToMillis(i.expiresAt as { __ts: string });

function summary(id: string, i: InviteDoc): InviteSummary {
  return {
    id,
    orgId: i.orgId,
    role: i.role,
    siteIds: i.siteIds,
    email: i.email,
    status: i.status,
    expiresAt: new Date(expiresMs(i)).toISOString(),
  };
}

/** `j***@g***.com`: enough for the invited person to recognise their address, not to learn it. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const dot = domain.lastIndexOf('.');
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  return `${local.slice(0, 1)}***@${host.slice(0, 1)}***${tld}`;
}

async function loadInvite(deps: Deps, id: string): Promise<InviteDoc> {
  if (!INVITE_ID.test(id)) throw new ApiError(404, 'invite_not_found', 'No such invitation');
  const snap = await deps.db.doc(paths.invite(id)).get();
  if (!snap.exists) throw new ApiError(404, 'invite_not_found', 'No such invitation');
  return inviteSchema.parse(fromFirestore(snap.data()));
}

/**
 * A new invite, or the renewed one when the address already has a pending invite to this
 * account: the same link, a new role, sites and 14 more days. A person already in the account
 * is refused, so an invite never changes a role; that is PATCH /api/members.
 */
export async function createInvite(
  deps: Deps,
  caller: Caller,
  staff: Staff,
  input: z.infer<typeof inviteRequestSchema>,
): Promise<{ invite: InviteSummary; renewed: boolean }> {
  const { db } = deps;
  const role = input.role ?? (deps.config.roles === 'admin' ? 'orgAdmin' : undefined);
  if (role === undefined) throw new ApiError(400, 'role_required', 'Choose Admin or Manager');
  if (deps.config.roles === 'admin' && role !== 'orgAdmin') {
    throw new ApiError(400, 'role_not_allowed', 'Everyone invited here becomes an admin');
  }

  const orgSnap = await db.doc(paths.org(staff.orgId)).get();
  if (!orgSnap.exists) throw new ApiError(403, 'no_account', 'There is no account to invite into');
  const org = orgSchema.parse(fromFirestore(orgSnap.data()));
  if (org.status !== 'active') {
    throw new ApiError(403, 'account_not_active', 'This account is suspended');
  }

  let siteIds: string[] = [];
  if (role === 'manager') {
    siteIds = [...new Set(input.siteIds ?? (org.starterSiteId ? [org.starterSiteId] : []))];
    if (siteIds.length === 0) {
      throw new ApiError(400, 'sites_required', 'Choose the establishment the manager looks after');
    }
    for (const id of siteIds) {
      const site = await db.doc(paths.site(id)).get();
      const parsed = site.exists ? siteSchema.safeParse(fromFirestore(site.data())) : null;
      if (!parsed?.success || parsed.data.orgId !== staff.orgId) {
        throw new ApiError(400, 'site_not_found', 'That establishment is not in your account');
      }
    }
  } else if (input.siteIds !== undefined && input.siteIds.length > 0) {
    throw new ApiError(400, 'bad_request', 'An admin covers every establishment');
  }

  const already = await db
    .collection('members')
    .where('orgId', '==', staff.orgId)
    .where('email', '==', input.email)
    .limit(1)
    .get();
  if (!already.empty) {
    throw new ApiError(409, 'already_member', 'That person is already in this account');
  }

  const now = deps.now();
  const fields = {
    siteIds,
    role,
    invitedBy: caller.uid,
    createdAt: ts(now),
    expiresAt: ts(now + INVITE_VALID_MS),
  };
  return db.runTransaction(async (t) => {
    const pending = await t.get(
      db
        .collection('invites')
        .where('orgId', '==', staff.orgId)
        .where('email', '==', input.email)
        .where('status', '==', 'pending')
        .limit(1),
    );
    const existing = pending.docs[0];
    if (existing) {
      t.update(existing.ref, write(fields));
      const doc = inviteSchema.parse({ ...(fromFirestore(existing.data()) as object), ...fields });
      return { invite: summary(existing.id, doc), renewed: true };
    }
    const id = newInviteId();
    const doc = inviteSchema.parse({
      orgId: staff.orgId,
      email: input.email,
      status: 'pending',
      ...fields,
    });
    t.create(db.doc(paths.invite(id)), write(doc));
    return { invite: summary(id, doc), renewed: false };
  });
}

function maskedName(deps: Deps, uid: string): Promise<string> {
  return deps.auth.getUser(uid).then(
    (u) => u.displayName?.trim() || maskEmail(u.email ?? ''),
    () => 'An admin',
  );
}

/** What the invite page shows before and after sign-in: the link is the only credential. */
export async function describeInvite(deps: Deps, id: string) {
  const invite = await loadInvite(deps, id);
  const orgSnap = await deps.db.doc(paths.org(invite.orgId)).get();
  const siteSnaps = await Promise.all(
    (invite.siteIds.length > 0
      ? invite.siteIds
      : [String(orgSnap.get('starterSiteId') ?? '')].filter((s) => s !== '')
    ).map((s) => deps.db.doc(paths.site(s)).get()),
  );
  const status = invite.status;
  const expired = expiresMs(invite) <= deps.now();
  return {
    id,
    status: status === 'pending' && expired ? 'expired' : status,
    role: invite.role,
    establishments: siteSnaps.filter((s) => s.exists).map((s) => String(s.get('name'))),
    accountName: String(orgSnap.get('name') ?? ''),
    invitedBy: await maskedName(deps, invite.invitedBy),
    email: maskEmail(invite.email),
    expiresAt: new Date(expiresMs(invite)).toISOString(),
  };
}

/** The invited verified email, on a pending invite that has not expired. */
async function answerable(deps: Deps, caller: Caller, id: string): Promise<InviteDoc> {
  const invite = await loadInvite(deps, id);
  if (lower(caller.token.email) !== invite.email) {
    throw new ApiError(403, 'wrong_email', 'This invitation is for another email address');
  }
  if (invite.status !== 'pending') {
    throw new ApiError(409, 'invite_not_pending', `This invitation was ${invite.status}`);
  }
  if (expiresMs(invite) <= deps.now()) {
    throw new ApiError(410, 'invite_expired', 'This invitation has expired. Ask for a new one');
  }
  return invite;
}

/** Accounts mode `one`: the person's own starter account must be empty, and it is removed. */
async function replaceOwnAccount(deps: Deps, uid: string, joining: string): Promise<void> {
  const { db } = deps;
  const own = `org_${uid}`;
  const others = (await membershipsOf(deps, uid)).filter((m) => m.orgId !== own);
  if (others.length > 0 && others.every((m) => m.orgId !== joining)) {
    throw new ApiError(409, 'already_in_account', 'You already belong to another account');
  }
  if (!(await db.doc(paths.org(own)).get()).exists) return;
  const tvs = await db.collection('devices').where('orgId', '==', own).limit(1).get();
  if (!tvs.empty) {
    throw new ApiError(
      409,
      'own_account_has_tvs',
      'Your own account has TVs. Move or remove them before joining another account',
    );
  }
  for (const c of ['sites', 'queues', 'playlists', 'members'] as const) {
    for (const d of (await db.collection(c).where('orgId', '==', own).get()).docs) {
      await db.recursiveDelete(d.ref);
    }
  }
  await db.doc(paths.org(own)).delete();
}

export async function acceptInvite(deps: Deps, caller: Caller, id: string): Promise<Active> {
  const { auth, db } = deps;
  const invite = await answerable(deps, caller, id);
  const user = await auth.getUser(caller.uid);
  if (user.customClaims?.role === 'platformAdmin') {
    throw new ApiError(409, 'platform_admin', 'A platform admin cannot join an account');
  }
  const email = lower(caller.token.email);
  await keepLegacyClaim(deps, caller.uid, email);
  if (deps.config.accounts === 'one') await replaceOwnAccount(deps, caller.uid, invite.orgId);

  const member = memberSchema.parse({
    orgId: invite.orgId,
    uid: caller.uid,
    email,
    displayName: user.displayName ?? null,
    role: invite.role,
    sites: invite.siteIds,
    addedAt: SERVER_TIMESTAMP,
    addedBy: invite.invitedBy,
  });
  await db.runTransaction(async (t) => {
    const ref = db.doc(paths.invite(id));
    const fresh = await t.get(ref);
    const memberRef = db.doc(`members/${memberId(invite.orgId, caller.uid)}`);
    const existing = await t.get(memberRef);
    if (fresh.get('status') !== 'pending') {
      throw new ApiError(409, 'invite_not_pending', 'This invitation was already answered');
    }
    if (existing.exists) {
      throw new ApiError(409, 'already_member', 'You are already in this account');
    }
    t.create(memberRef, write(member));
    t.update(ref, { status: 'accepted' });
  });
  const active = activeOfMember(member);
  await setActive(deps, caller.uid, active);
  return active;
}

export async function declineInvite(deps: Deps, caller: Caller, id: string): Promise<void> {
  await answerable(deps, caller, id);
  await deps.db.runTransaction(async (t) => {
    const ref = deps.db.doc(paths.invite(id));
    if ((await t.get(ref)).get('status') !== 'pending') {
      throw new ApiError(409, 'invite_not_pending', 'This invitation was already answered');
    }
    t.update(ref, { status: 'declined' });
  });
}

export async function cancelInvite(deps: Deps, staff: Staff, id: string): Promise<void> {
  const invite = await loadInvite(deps, id);
  if (invite.orgId !== staff.orgId) {
    throw new ApiError(404, 'invite_not_found', 'No such invitation');
  }
  await deps.db.runTransaction(async (t) => {
    const ref = deps.db.doc(paths.invite(id));
    const status = (await t.get(ref)).get('status') as string;
    if (status !== 'pending') {
      throw new ApiError(409, 'invite_not_pending', `This invitation was ${status}`);
    }
    t.update(ref, { status: 'cancelled' });
  });
}

/** Pending, unexpired invites for a verified address, for /api/me and the sign-up check. */
export async function pendingInvitesFor(
  deps: Deps,
  email: string,
): Promise<{ id: string; doc: InviteDoc }[]> {
  const snap = await deps.db
    .collection('invites')
    .where('email', '==', lower(email))
    .where('status', '==', 'pending')
    .get();
  return snap.docs
    .map((d) => ({ id: d.id, doc: inviteSchema.parse(fromFirestore(d.data())) }))
    .filter((i) => expiresMs(i.doc) > deps.now());
}

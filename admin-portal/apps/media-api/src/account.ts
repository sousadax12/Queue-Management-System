import {
  type CustomClaims,
  SERVER_TIMESTAMP,
  memberSchema,
  paths,
  userSchema,
} from '@qms/contract';
import { toFirestore } from '@qms/contract/admin';
import { z } from 'zod';
import type { Caller } from './auth.js';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';
import { lower } from './claims.js';
import { pendingInvitesFor } from './invites.js';
import { buildStarterDocs, starterIds } from './starter.js';

/** An IANA zone name the runtime knows. */
export const timeZoneSchema = z.string().refine((z) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: z });
    return true;
  } catch {
    return false;
  }
}, 'not a time zone');

export const accountRequestSchema = z.strictObject({
  /** IANA zone for the starter site, e.g. `Europe/Lisbon`. */
  timeZone: timeZoneSchema.default('UTC'),
  locale: z.string().min(2).max(35).default('en'),
  /** A person with a waiting invitation gets their own account only when they ask for it. */
  ownAccount: z.boolean().default(false),
});

export interface AccountResult {
  orgId: string;
  siteId: string;
  status: string;
  created: boolean;
}

const write = (v: unknown) => toFirestore(v) as Record<string, unknown>;

function accountName(caller: Caller, displayName: string | undefined): string {
  const named = (caller.token.name as string | undefined) ?? displayName ?? '';
  const fallback = (caller.token.email ?? '').split('@')[0] ?? '';
  return (named.trim() || fallback.trim() || 'My account').slice(0, 100);
}

const MAX_GENERATIONS = 20;

/**
 * The person's starter account is theirs again only while they are in it (or it predates
 * memberships). Someone removed from it, or who left it, is a new customer: their next sign-up
 * is a new account beside it, never admin of the one they lost.
 */
async function ownGeneration(deps: Deps, uid: string): Promise<number> {
  const { db } = deps;
  for (let g = 1; g <= MAX_GENERATIONS; g++) {
    const org = starterIds(uid, g).org;
    if (!(await db.doc(paths.org(org)).get()).exists) return g;
    if ((await db.doc(paths.member(org, uid)).get()).exists) return g;
    const others = await db.collection('members').where('orgId', '==', org).limit(1).get();
    if (others.empty) return g;
  }
  throw new ApiError(409, 'too_many_accounts', 'This sign-in has made too many accounts');
}

/**
 * Sign-up: the caller's org with a starter site, screen and queue, then their claims
 * and `users/{uid}` mirror. Safe to repeat: the ids come from the uid, the docs are created
 * only when the org is missing, and the claims are set only when they differ.
 */
export async function createAccount(
  deps: Deps,
  caller: Caller,
  input: z.infer<typeof accountRequestSchema>,
): Promise<AccountResult> {
  const { auth, db } = deps;
  const generation = await ownGeneration(deps, caller.uid);
  const ids = starterIds(caller.uid, generation);
  const user = await auth.getUser(caller.uid);
  const current = user.customClaims ?? {};
  if (current.role !== undefined && !(current.role === 'orgAdmin' && current.org === ids.org)) {
    throw new ApiError(409, 'already_has_role', 'This sign-in already belongs to another account');
  }

  if (current.role === undefined && !input.ownAccount) {
    const waiting = await pendingInvitesFor(deps, caller.token.email ?? '');
    if (waiting.length > 0) {
      throw new ApiError(
        409,
        'pending_invite',
        'You have an invitation. Accept it, or ask for your own account',
      );
    }
  }

  const docs = buildStarterDocs({
    uid: caller.uid,
    generation,
    accountName: accountName(caller, user.displayName),
    timeZone: input.timeZone,
    locale: input.locale,
  });
  const mirror = userSchema.parse({
    email: caller.token.email,
    displayName: user.displayName ?? null,
    role: 'orgAdmin',
    orgId: ids.org,
    sites: [],
    updatedAt: SERVER_TIMESTAMP,
    updatedBy: caller.uid,
  });

  const membership = memberSchema.parse({
    orgId: ids.org,
    uid: caller.uid,
    email: lower(caller.token.email),
    displayName: user.displayName ?? null,
    role: 'orgAdmin',
    sites: [],
    addedAt: SERVER_TIMESTAMP,
    addedBy: caller.uid,
  });

  const { created, status } = await db.runTransaction(async (t) => {
    const orgRef = db.doc(paths.org(ids.org));
    const existing = await t.get(orgRef);
    if (existing.exists) {
      return { created: false, status: String(existing.get('status')) };
    }
    t.create(orgRef, write(docs.org));
    t.create(db.doc(paths.site(ids.site)), write(docs.site));
    t.create(db.doc(paths.screen(ids.site, ids.screen)), write(docs.screen));
    t.create(db.doc(paths.queue(ids.queue)), write(docs.queue));
    t.set(db.doc(paths.user(caller.uid)), write(mirror));
    t.set(db.doc(paths.member(ids.org, caller.uid)), write(membership));
    return { created: true, status: docs.org.status };
  });

  const claims: CustomClaims = { role: 'orgAdmin', org: ids.org, sites: [] };
  if (current.role !== claims.role || current.org !== claims.org) {
    await auth.setCustomUserClaims(caller.uid, { ...current, ...claims });
  }
  return { orgId: ids.org, siteId: ids.site, status, created };
}

import type { DecodedIdToken } from 'firebase-admin/auth';
import type { MiddlewareHandler } from 'hono';
import type { Deps } from './deps.js';
import { ApiError } from './errors.js';

export interface Caller {
  uid: string;
  token: DecodedIdToken;
}

export type Env = { Variables: { caller: Caller } };

/**
 * Firebase ID token check (revocation included). Only a signed-in person with a verified
 * email gets through: not anonymous TV boxes, and not an unverified password sign-up.
 */
export const requireVerifiedUser =
  (deps: Deps): MiddlewareHandler<Env> =>
  async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match?.[1]) throw new ApiError(401, 'unauthenticated', 'Sign in first');
    let token: DecodedIdToken;
    try {
      token = await deps.auth.verifyIdToken(match[1], true);
    } catch {
      throw new ApiError(401, 'invalid_token', 'The sign-in is invalid or has expired');
    }
    if (token.firebase.sign_in_provider === 'anonymous' || !token.email) {
      throw new ApiError(403, 'no_account', 'Only signed-in people with an email can do this');
    }
    if (token.email_verified !== true) {
      throw new ApiError(403, 'email_not_verified', 'Verify your email first');
    }
    c.set('caller', { uid: token.uid, token });
    await next();
  };

/** The org of an org admin, from the token's claims (media-api set them; the browser cannot). */
export function orgAdminOf(caller: Caller): string {
  const { role, org } = caller.token as { role?: unknown; org?: unknown };
  if (role !== 'orgAdmin' || typeof org !== 'string' || org === '') {
    throw new ApiError(403, 'not_org_admin', 'Only an account admin can do this');
  }
  return org;
}

export interface Staff {
  orgId: string;
  role: 'orgAdmin' | 'manager';
  /** Sites of a manager; empty for an admin, who acts on every site. */
  sites: string[];
}

/** The account an admin or a manager is working in, from the token's claims. */
export function staffOf(caller: Caller): Staff {
  const { role, org, sites } = caller.token as { role?: unknown; org?: unknown; sites?: unknown };
  if ((role !== 'orgAdmin' && role !== 'manager') || typeof org !== 'string' || org === '') {
    throw new ApiError(403, 'not_staff', 'Only an account admin or manager can do this');
  }
  const mine = Array.isArray(sites) ? sites.filter((s): s is string => typeof s === 'string') : [];
  return { orgId: org, role, sites: role === 'manager' ? mine : [] };
}

/** The membership in use by any role, from the token's claims; null when the person has none. */
export function activeOf(caller: Caller): { orgId: string; role: string } | null {
  const { role, org } = caller.token as { role?: unknown; org?: unknown };
  if (typeof role !== 'string' || typeof org !== 'string' || org === '') return null;
  return { orgId: org, role };
}

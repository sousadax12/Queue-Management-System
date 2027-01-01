import { z } from 'zod';
import { docIdSchema, uidSchema, writeTimestampSchema } from './common.js';

/** Roles a membership can carry. `platformAdmin` has no membership: it is not tied to an account. */
export const MEMBER_ROLES = ['orgAdmin', 'manager', 'operator'] as const;
export const memberRoleSchema = z.enum(MEMBER_ROLES);
export type MemberRole = z.infer<typeof memberRoleSchema>;

/** Roles an invite can grant: Admin (`orgAdmin`) or Manager of the invited sites. */
export const INVITE_ROLES = ['orgAdmin', 'manager'] as const;
export const inviteRoleSchema = z.enum(INVITE_ROLES);
export type InviteRole = z.infer<typeof inviteRoleSchema>;

/** The doc id of a membership: one per person and account. */
export const memberId = (orgId: string, uid: string) => `${orgId}_${uid}`;

/** Addresses are compared lowercased everywhere, so they are stored lowercased. */
export const emailSchema = z.email().refine((e) => e === e.toLowerCase(), 'must be lowercase');

/** Sites a role needs: admins act on the whole account, everyone else on named sites. */
function checkSites(
  v: { role: string; sites: string[] },
  path: 'sites' | 'siteIds',
  ctx: z.RefinementCtx,
): void {
  if (v.role === 'orgAdmin' && v.sites.length > 0) {
    ctx.addIssue({ code: 'custom', path: [path], message: 'orgAdmin covers every site' });
  }
  if (v.role !== 'orgAdmin' && v.sites.length === 0) {
    ctx.addIssue({ code: 'custom', path: [path], message: `${v.role} needs at least one site` });
  }
}

/**
 * `members/{orgId}_{uid}`: a person's role in an account, written by media-api only. The
 * custom claims `{role, org, sites}` are this doc for the membership the person has in use.
 */
export const memberSchema = z
  .strictObject({
    orgId: docIdSchema,
    uid: uidSchema,
    email: emailSchema,
    displayName: z.string().nullable(),
    role: memberRoleSchema,
    /** Sites of a manager or operator; empty for an admin. */
    sites: z.array(docIdSchema),
    addedAt: writeTimestampSchema,
    /**
     * uid of who added the person (an inviter, or the person at sign-up), or a script: the
     * grant scripts' `--by` (default `script:grant-operator`, `script:grant-org-admin`),
     * `script:backfill:members`, or `system:legacy-claim`.
     */
    addedBy: z.string().min(1),
  })
  .superRefine((m, ctx) => {
    checkSites(m, 'sites', ctx);
  });
export type MemberDoc = z.infer<typeof memberSchema>;

export const INVITE_STATUSES = ['pending', 'accepted', 'declined', 'cancelled'] as const;
export const inviteStatusSchema = z.enum(INVITE_STATUSES);
export type InviteStatus = z.infer<typeof inviteStatusSchema>;

/** How long an invite can be accepted, from when it was made or renewed. */
export const INVITE_VALID_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * `invites/{id}`: the id is 192 random bits, and is the link token. Written by media-api only;
 * only the invited verified email can accept.
 */
export const inviteSchema = z
  .strictObject({
    orgId: docIdSchema,
    /** Establishments a manager may act on; empty for an admin. */
    siteIds: z.array(docIdSchema),
    email: emailSchema,
    role: inviteRoleSchema,
    invitedBy: uidSchema,
    createdAt: writeTimestampSchema,
    expiresAt: writeTimestampSchema,
    status: inviteStatusSchema,
  })
  .superRefine((i, ctx) => {
    checkSites({ role: i.role, sites: i.siteIds }, 'siteIds', ctx);
  });
export type InviteDoc = z.infer<typeof inviteSchema>;

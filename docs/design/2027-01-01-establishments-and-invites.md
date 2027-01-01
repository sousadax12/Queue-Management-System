# Design: shared management: establishments, people and invites

## Status

**Accepted, parts 1, 2 and 3 built (2027-01-01).** Epic #74, part 1 is #75, part 2 is #76, part 3 is #77. The plan was approved before it
was built; this document records it, with the contract part 1 builds.

## Context

An account (`orgs/{orgId}`) has one admin, the person who signed up. A shop that wants its staff to
manage the same TVs and queues has to share that one sign-in. The owner asked to sign in, invite
another email to manage the queues, and (if it helps) to add the idea of an establishment, with
TVs and queues on establishments and people on establishments.

## Plan and choices

- **The establishment is the existing site.** `sites/{siteId}` already is one: every TV
  (`devices.siteId`) and queue (`queues.siteId`) records it, and pairing, the Queues page and the
  rules already work per site. No new entity, and no TV or queue moves. The portal names it.
- **People are new.** A membership, `members/{orgId}_{uid}`, is a person's role in an account. An
  invite, `invites/{id}`, asks an email to take one.
- **Two roles to invite.** Admin is today's `orgAdmin`: TVs, queues, renaming and people. Manager is
  the existing `manager` role for the establishment: TVs and queues, without renaming or people.
  Operators stay box sign-ins and only come from the backfill and the grant scripts. The inviter picks
  Admin or Manager for each invite.
- **Claims keep their shape.** `{role, org, sites}` describe the membership in use, so the TV apps and
  every existing rule stay as they are. A person in several accounts switches which one the claims
  describe.
- **The link is the invite.** The invite's random id (192 bits) is the token: `/invite/{id}`. Only the
  invited verified email can accept, for 14 days. Sharing is by hand (`delivery=link`); a later part
  may send mail.
- **The rules gain two server-written reads.** Nothing in them lets a browser write a membership or an
  invite.
- **Removal is immediate on the server.** Removing a person revokes their refresh tokens, so media-api
  refuses them at once. Firestore's rules read the token's claims, which the person keeps for up to an
  hour; that is the price of claims. A role change revokes sessions for the same reason.
- **The account always keeps an admin.** The last admin can be neither demoted nor removed, nor leave.
- **Nothing changes at deploy.** `backfill:members` writes a membership per existing role claim
  and renames a site called "Main site" to its account's name.

## Contract

`members/{orgId}_{uid}`: `{orgId, uid, email, displayName, role orgAdmin|manager|operator, sites,
addedAt, addedBy}`. An admin has no sites; a manager or operator at least one. `addedBy` is a uid (the inviter, or the person at sign-up), or a script: `script:backfill:members`, the grant scripts' `--by` (by default `script:grant-operator` or `script:grant-org-admin`), or `system:legacy-claim` (below).

`invites/{id}`: `{orgId, siteIds, email (lowercased), role orgAdmin|manager, invitedBy, createdAt,
expiresAt (+14 days), status pending|accepted|declined|cancelled}`. Expired is not stored: it is a
pending invite past `expiresAt`.

Rules: a member reads their own memberships (in any account, not only the one in their claims); an
account's admins read its members and invites; every client write is denied.

### media-api

| Endpoint                                      | Who                  | Notes                                                                                                |
| --------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------- |
| `POST /api/invites`                           | admin                | Refuses a member (409). Re-inviting a pending address renews it (same link). 20 an hour per account. |
| `GET /api/invites/{id}`                       | the link             | No sign-in: establishment, inviter, role, masked email, status. The link is the credential.          |
| `POST /api/invites/{id}/accept`, `decline`    | the invited email    | Verified email, pending, not expired.                                                                |
| `DELETE /api/invites/{id}`                    | admin                | Cancels.                                                                                             |
| `PATCH`, `DELETE /api/members/{uid}`          | admin; anyone leaves | Never the last admin; revokes the person's sessions.                                                 |
| `GET /api/me`                                 | signed in            | Account in use, memberships, invitations waiting.                                                    |
| `POST /api/me/active` `{orgId}`               | signed in            | Switches the claims and the `users` mirror.                                                          |
| `POST /api/pair`, `DELETE /api/devices/{uid}` | admin or manager     | A manager only for their own sites. `siteId` in the pair body names the site.                        |
| `POST /api/devices/{uid}/move` `{siteId}`     | admin or manager     | A manager only between their own sites. Drops the TV's own screen.                                   |
| `POST /api/sites` `{name, timeZone}`          | admin                | Adds an establishment and its `queues_only` default screen.                                          |

A first sign-in with a waiting invite gets no account of its own: `POST /api/account` answers
`pending_invite` until the body has `ownAccount: true`.

### Choices made while building

- `GET /api/invites/{id}` needs no sign-in, so the invite page can say who invites before asking to
  sign in. It gives a masked email and no uid. Anyone with the link could read it, as anyone with the
  link could accept if they held the address.
- An accepted invite makes its account the one in use at once.
- A person whose role claim predates memberships (the backfill has not run) gets it written as a
  membership (`system:legacy-claim`) before their claims move, so accepting never orphans their own account.
- A person removed from (or who left) the account they signed up with is a new customer at their next sign-up: `POST /api/account` makes a new account beside the old one (ids from the uid and a counter) instead of making them admin of the old one again.
- Accepting refuses when the person's old role claim cannot be kept as a membership, so their own account is never orphaned.
- Sign-up names the starter site after the account, as the backfill does for older accounts.
- `grant-operator` and `grant-org-admin` write the membership with the claims.

### Choices made while building the portal (part 2)

- **Managers get the same three pages as admins** (Your TVs, Queues, Add a TV), without People. The
  rules only match a manager's query when it names their establishment, so their device and queue
  queries filter on `siteId` as well as `orgId`; admins keep the account-wide query.
- **The header names the establishment** (its site's name, live) and opens a menu: switch to another
  account, rename (admins), leave. Switching is `POST /api/me/active` then a token refresh, so the
  claims, and with them every listener, follow. Leaving signs the person out, because the server
  revoked their sessions.
- **Only admins rename the establishment,** and the rename writes the site and the account's name
  together. Each account has one establishment until part 3, and the switcher and the invite page
  show the account's name, so every name stays in agreement.
- **`/invite/{id}` is open to anyone with the link.** It names who invites, the establishment and the
  role, then offers Google or a password for the invited address (Firebase sends the verification
  email, which returns to the link). Accept switches to the establishment; a wrong address gets the
  server's refusal and a way to sign in with another.
- **A first sign-in with waiting invitations** is not given an account of its own: the portal lists
  them beside "Start my own account" (`ownAccount: true`). After declining every invitation, a Google sign-in gets one set up; a password sign-in lands on No access.
- **Each page load asks for a fresh token once.** A cached token keeps the old claims for up to an
  hour; the refresh makes a removed or demoted person's next load follow the server. A refusal of the
  session (401) while setting up signs them out.
- **People** reads `members` and `invites` live (admin-only rules), shows box sign-ins apart from
  people with a warning on Remove that boxes still signed in with one stop, and gives each pending
  invite Copy link, Share (where the phone offers a share sheet) and Cancel.

### Choices made while building several establishments (part 3)

The captain answered `establishments=several`: one account holds several establishments.

- **An establishment is still a site; the account still has one starter site** (`orgs.starterSiteId`),
  which `POST /api/pair` uses when no `siteId` is sent, so older clients keep working.
- **Adding one is server-side.** `POST /api/sites` (admin) `{name, timeZone}` writes the site and its
  default screen together, because the rules only let a screen be created in a site that exists. The
  screen is `queues_only` and shows every queue of the site, as sign-up makes. The locale is the starter
  site's. An account holds at most 20 establishments. Renaming stays a client write (rules:
  admins and the site's managers); only admins are offered it.
- **The account's name follows the establishment's only while there is one.** With a single
  establishment, rename still writes the site and the account together (part 2). With several the account
  keeps its name, and the header shows it instead of an establishment.
- **`POST /api/pair` takes `siteId`.** An admin may name any site of the account, a manager any of theirs
  (a manager with several must name one: `site_required`). A site of another account is
  `404 site_not_found`. The account's TV limit counts boxes in every establishment, in the same
  transaction as before.
- **A TV moves with `POST /api/devices/{uid}/move` `{siteId}`** (admin, or a manager of both the old and
  the new establishment). Its own screen `scr_<uid>` belongs to the old site and is deleted, and the box
  points at the new site's default screen. Name and pairing stay. Queues do not move.
- **Queue names are unique per establishment,** checked in the form (rules cannot): a queue may share a
  name with one in another establishment. Creating a queue picks the establishment; an existing queue
  cannot change it (the rules forbid it).
- **Lists group by establishment.** Your TVs and Queues show a heading per establishment once the
  account has several; with one, the pages look as before. An admin reads the account by `orgId`; a
  manager's queries name their sites with `siteId in [...]`, which the existing rules match.
- **Invites and members pick establishments** for a Manager (a multi-select when the account has several;
  with one the server's default stands). Change role also edits a manager's establishments.
- **Add a TV asks which establishment** (by scan or by typing) once there are several.

## Pieces

1. **people-server** (this part): contract, rules, media-api, backfill, this document.
2. **people-portal** (built): People page, `/invite/{id}` page with Google or password sign-in for that
   email, the switcher, Manager access to Your TVs, Queues and Add a TV.
3. **several-establishments** (built): Establishments page, pick the establishment when pairing or adding a queue, TVs and queues grouped, moving a TV, Managers invited per establishment.
4. **invite-emails:** send invites through a mail service, only if the link proves not enough.
5. After the merge of part 1, on its own approval: `backfill:members` on the production project, dry
   run first, read back.

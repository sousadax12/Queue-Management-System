# Design: customer queues page in the portal

## Status

**Accepted and built (2027-01-01).** The owner asked for a place in the portal to see and add
queues, after pairing a TV by QR code worked. This adds one page to the web portal
(`admin-portal/apps/web`); nothing else changes.

## Context

Until now a customer could sign up and add TVs, but the only queue they had was `Queue 1`,
which sign-up creates. The portal had no queue screen. What already handles queues an account
adds, so none of it changes:

- `POST /api/account` creates the org, its starter site (`orgs/{org}.starterSiteId`), a default
  screen showing every queue of the site, and `Queue 1`.
- `firestore.rules` let an org admin create, update and delete queues of their own org's sites
  (`validQueue` needs every legacy field; `siteInOrg` blocks other orgs). `rules-tests` own that.
- The display TV reads queues where `siteId` equals its site and lists them by name. The
  operator TV's setup screen lists them too, and a deleted queue sends it back to setup.

## Plan

One **Queues** page at `/queues`, for customers (org admins) only, between **Your TVs** and
**Add a TV** in the sidebar and the phone bar. Staff see no tab and are redirected to `/`.

- **List:** the account's queues (`orgId == claims.org`, live), in the TVs' order (`Queue.BY_NAME`:
  plain string order, then id; never locale order). Each row shows its icon on its colour, name,
  Sound on or off and the live number.
- **Add a queue:** saved into an establishment: the only one, or the one picked when the account has several. Fields: name, icon, background colour, text colour,
  sound. Everything else takes `QUEUE_DEFAULTS`, and the doc is checked against the contract's
  `queueSchema` before it is written. Colours are unsigned ARGB (`0xFFRRGGBB`); sound is 1 or 0.
- **Edit:** the same form. Only changed fields are written, with the audit fields, so an edit
  leaves everything else as it is.
- **Reset to 0:** in the edit form, next to "Now at N"; writes `number: 0`. A row carries only its
  live number and Edit, so one stray tap cannot reset a live queue.
- **Delete:** in the edit form too; asks first and says operator TVs using the queue go back to
  choosing one.
- **Empty state** offers Add a queue; an account with no establishment shows an error instead.

## Choices

| Choice   | Picked                                                                                                                                                                                                                                               | Why                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Icons    | All 1,422 Font Awesome 7 Free Solid glyphs, bundled with the portal (no CDN): today's 24 as Suggested, then category chips and a search over names and English search terms, loaded when the picker opens; a queue with an icon not offered keeps it | A test checks every offered code point is in the TVs' bundled font |
| Colours  | 8 swatches plus a custom colour; text colour is white or black by contrast unless overridden                                                                                                                                                         | Readable on a TV from a distance with no design effort             |
| Names    | 1 to 40 characters, unique within the establishment (was: the account), ignoring case                                                                                                                                                                | Operators pick by name on the TV                                   |
| Sites    | One site per account, no site picker (replaced by several establishments: see establishments-and-invites, part 3)                                                                                                                                    | Sign-up makes one                                                  |
| Limits   | No per-account queue limit                                                                                                                                                                                                                           | Rules cannot count; the 3-TV limit bounds reads                    |
| Form     | One modal for add and edit, full screen on phones, with a preview of the operator TV's tile                                                                                                                                                          | Same form on both                                                  |
| Language | English only                                                                                                                                                                                                                                         | Matches the rest of the portal                                     |

## Pieces

1. `src/data/queues.ts`: live list, site lookup, form to doc mapping, writes.
2. `src/pages/QueuesPage.tsx`, the `/queues` route and the nav link.
3. Tests: unit (mapping, order, names), routes (staff redirected), Playwright on the emulators
   (add, TV reads it, duplicate refused, edit, reset, delete).

## Not in this change

More sites; per-TV queue choice (the display's interim screen ignores it until TV milestone M3);
calling numbers from the phone (operator console, after the pilot); assigning an operator TV's
queue from the portal; staff queue screens; Portuguese UI. The display TV's interim screen shows
only the first queues that fit (four at 1080p), which is a display limit, not a portal one.

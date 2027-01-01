# Design: give the hand-made Santos account an admin, so its boxes can pair

## Status

**Accepted and built (2027-01-01).** Issue #72. A part of the plan that found why the shop's
sign-in sees no TVs in the portal.

## Context

The Santos customer was set up by hand before the portal, in the same Firebase project the portal
uses. Its org has queues and a shared operator sign-in, but no admin, no
`starterSiteId` and no default screen on its site. The portal shows **Your TVs** only to an org
admin, and pairing a box answers `no_starter_site` for an org without a starter site. The shop's
boxes sign in with a password, so they never made a TV record. No data lives in another project,
so nothing is exported or imported; copying the account would give the queues new ids and move
every box.

## Plan and choices

- **A script beside `grant-operator`:** `grant-org-admin` (`admin-portal/packages/contract`).
  For an existing account, org and site of that org it sets the orgAdmin claims and the mirror,
  the org's `starterSiteId` when missing, and a `queues_only` default screen when the site has
  none. `maxDevices` stays unset unless given. Reading and writing go through the existing
  Admin SDK helpers and the contract schemas.
- **Admin:** the shop's existing operator sign-in, chosen by the owner. Its password is typed on
  the shop's boxes, so until it is reset it is an admin credential; it is reset once every box
  is paired.
- **Guards:** `--dry-run`; `--production` for `santos-1b6f6`; a missing org or site, or a site of
  another org, is refused. An account that admins another org needs `--leave-org`, which also
  sends that org's TVs back to pairing like `DELETE /api/devices/:uid`.
- **Order of writes:** TVs, screen, site, org, then claims and mirror, so a failure leaves the
  account as it was and the error lists what was written.
- **Pairing is the documented way a box joins an account:** DEPLOY.md step 8, the operator
  accounts guide and the android-tv README; the shared operator account stays for boxes that
  cannot pair.
- **A test TV** paired in the owner's own account stays there.

## Pieces

1. The script, its library function and emulator tests.
2. The documents above.
3. After the merge, on its own approval: dry run, then `--org org_santos --site site_santos`
   against `santos-1b6f6`, read back. The queues and other operator accounts are not touched.

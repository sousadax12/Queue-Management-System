# Operator accounts

The operator app (the Flutter app today, the native `:operator` app from
[the native operator design](design/2026-11-21-native-operator-app.md)) signs in with an email
and password. Under `firestore.rules` v1 an account only works if:

- its email is verified (`emailVerified: true`), and
- it has the custom claims `{role, org, sites}`: `role` is `operator` or `manager`, `org` is
  the org id, and `sites` lists the sites whose queues it may see and advance.

**Pairing is the way a box joins an account.** The native operator app shows a pairing code at
its login screen; an admin adds it in the portal (**Add a TV**), and the box needs no password.
The shared operator account below is kept only for boxes that cannot pair: the Flutter operator
app, which has no pairing screen until it is cut over, and any box where pairing is not possible.
Once every box of an account is paired, reset the shared account's password in the Firebase
console so that no box can sign in with it.

The `grant-operator` CLI creates these accounts. It lives in
[`admin-portal/packages/contract`](../admin-portal/packages/contract), beside
`grant-platform-admin` and `grant-org-admin`, and uses the Admin SDK.

## Before you start: backfill the queues

The operator app lists queues with `orgId == <org>` and `siteId in <sites>`. Flutter-era queue
docs have neither field, so the rules hide them and the operator sees an empty list. Backfill
them first, once per site (see the
[backfill section of the portal README](../admin-portal/README.md#backfill-orgid--siteid-on-existing-queues)):

```bash
cd admin-portal
pnpm backfill:queues --org <orgId> --site <siteId> --project <id>            # dry run
pnpm backfill:queues --org <orgId> --site <siteId> --project <id> --apply
```

The org (`orgs/<orgId>`) and its sites (`sites/<siteId>`) must also exist. `grant-operator`
refuses an org or site it can't find.

## Shared accounts, for boxes that cannot pair

A box that can pair is added in the portal and needs no account of its own. For the boxes that
cannot, the default is **one operator account per site** (design question Q5): those boxes share
it. Give it an address you control for that site, such as `porto@<your-domain>`. One account per
person also works, and the CLI doesn't care which you choose: run it once per account. An org
with no admin yet gets one first, see
[Make an existing account an org admin](#make-an-existing-account-an-org-admin).

A `manager` account works like an operator in the app (it advances the queues of its sites).
The portal will give managers more later. Give a manager several sites with repeated `--site`.

## Create an account

From `admin-portal/`:

```bash
# Auth + Firestore emulators (the default)
pnpm grant-operator --email porto@example.com --org <orgId> --site <siteId>

# A real project: check first, then run it
FIREBASE_SERVICE_ACCOUNT="$(cat ~/keys/sa.json)" \
  pnpm grant-operator --email porto@example.com --org <orgId> --site <siteId> --project <id> --dry-run
FIREBASE_SERVICE_ACCOUNT="$(cat ~/keys/sa.json)" \
  pnpm grant-operator --email porto@example.com --org <orgId> --site <siteId> --project <id>
```

It creates the user if it doesn't exist, sets `emailVerified: true`, sets the claims, and writes
the `users/{uid}` mirror the portal reads. By default it generates a 24-character password and
prints it **once**: pass it to whoever sets up the boxes over a private channel. To choose the
password yourself, add `--prompt-password` (it asks twice without echoing; when stdin is not a
terminal it reads the first line).

| Option                       | What it does                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------- |
| `--email <email>`            | Required. The account's sign-in email.                                            |
| `--org <orgId>`              | Required. Must exist.                                                             |
| `--site <siteId>`            | Required, repeatable or comma-separated. Every site must belong to `--org`.       |
| `--role operator \| manager` | Default `operator`.                                                               |
| `--name <display name>`      | Display name, for example `Balcão Porto`.                                         |
| `--prompt-password`          | Ask for the password of a new account instead of generating one.                  |
| `--dry-run`                  | Check the org, the sites and the account, print what would happen, write nothing. |
| `--project <id>`             | A real project. Without it the CLI targets the emulators.                         |
| `--production`               | Also required for the production project (`santos-1b6f6`).                        |
| `--by <who>`                 | `updatedBy` on the mirror. Default `script:grant-operator`.                       |

Credentials for a real project: the service account JSON in `FIREBASE_SERVICE_ACCOUNT`, or a key
file path in `GOOGLE_APPLICATION_CREDENTIALS`. The emulators need none.

## What it refuses

- An org that doesn't exist, a site that doesn't exist, or a site of another org.
- An empty site list, or more than 30 sites (Firestore caps the operator's `siteId in` query at
  30 values).
- An existing account that is a `platformAdmin` or `orgAdmin` (it never demotes an admin), or an
  operator or manager of another org (it never moves an account between orgs). Change those by
  hand in the Firebase console.
- The production project without `--project santos-1b6f6 --production`, and a real project while
  the emulator variables (`FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`) are set.

## Change an existing account

Run it again with the new sites (or role). The role and the site list are **replaced**, not
merged, and other custom claims are kept. The password is never changed: reset it in the Firebase
console (**Authentication > Users**). Running it on an existing account also marks its email as
verified, because the rules ignore unverified accounts.

A box that is already signed in picks up new claims on its next ID-token refresh (at most an
hour), or right away when the operator signs out and in again.

## Make an existing account an org admin

An org set up by hand, before the portal, has operator accounts but no admin, no pairing site
and no default screen, so nobody sees **Your TVs** and a box cannot pair into it (pairing
answers `no_starter_site`). `grant-org-admin` fixes that for an account that already exists,
the org and one of its sites:

```bash
cd admin-portal
pnpm grant-org-admin --email owner@example.com --org <orgId> --site <siteId> --project <id> --dry-run
pnpm grant-org-admin --email owner@example.com --org <orgId> --site <siteId> --project <id>
```

It sets the claims `{role: orgAdmin, org, sites: []}` (other claims kept) and the `users/{uid}`
mirror; sets the org's `starterSiteId` to the site when the org has none; and, when the site has
no `defaultScreenId`, creates a `queues_only` screen like the sign-up starter screen and points
the site at it. It changes `maxDevices` only when you pass `--max-devices <n>` (an org without one has no limit),
and it never touches queues or other accounts. Like `grant-operator`, it marks the account's
email as verified, because the rules ignore unverified accounts. It checks that the org (active)
and the site parse under the schemas pairing uses, so a dry run shows an org that pairing would
still refuse. It is safe to run twice.

| Option              | What it does                                                     |
| ------------------- | ---------------------------------------------------------------- |
| `--email <email>`   | Required. An account that already exists.                        |
| `--org <orgId>`     | Required. Must exist.                                            |
| `--site <siteId>`   | Required. Must belong to `--org`; new boxes pair into it.        |
| `--max-devices <n>` | Set the org's TV limit. Omitted: the limit is left as it is.     |
| `--leave-org`       | Allow an account that already works for another org; see below.  |
| `--dry-run`         | Check everything, print the steps, write nothing.                |
| `--project <id>`    | A real project. Without it the CLI targets the emulators.        |
| `--production`      | Also required for the production project (`santos-1b6f6`).       |
| `--by <who>`        | `updatedBy` on what it writes. Default `script:grant-org-admin`. |

It refuses a missing account, org or site, a site of another org, and a platform admin. An
account that already works for **another org** needs `--leave-org`. When that account admins the
other org, the flag also sends every TV of that org back to its pairing screen, as
`DELETE /api/devices/:uid` does for one TV (the box's own screen is removed too), because those
TVs would otherwise stay in an org nobody administers. The dry run lists them.

Everything is checked before anything is written. The writes run in this order: the TVs, the
screen, the site, the org, then the claims and the mirror. If one fails, the error lists what
was already written; run it again to finish. The new admin picks up the role when they sign out
and in again. Then pair each box as above.

## Tests

- `admin-portal/packages/contract/test/emulator/grant-operator.emulator.test.ts`: the CLI and
  its checks, on the Auth and Firestore emulators.
- `admin-portal/packages/contract/test/emulator/grant-org-admin.emulator.test.ts`:
  `grant-org-admin`: each write, each refusal, the dry run, `--leave-org` and a failure partway.
- `admin-portal/packages/rules-tests/test/operator-account.test.ts`: an account the CLI creates
  signs in through the web SDK and runs the operator queue query against the real
  `firestore.rules`. It can advance its own site's queues and is denied another site's or
  org's.

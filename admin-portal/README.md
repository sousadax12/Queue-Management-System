# Admin portal workspace

This pnpm workspace holds the web admin portal for the Queue Management System. The design is in
[`docs/design/2026-11-15-admin-portal.md`](../docs/design/2026-11-15-admin-portal.md).

| Package                                        | What                                                                                                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`packages/contract`](packages/contract)       | The Firestore contract shared with the Android TV app: zod schemas and TS types, golden fixtures, the seed and claim script, and the queue backfill.                           |
| [`apps/web`](apps/web)                         | The portal: Vite + React + TypeScript, TanStack Router, Mantine, Firebase Auth (Google + email/password), role-gated routes, an installable phone app (PWA) with a QR scanner. |
| [`packages/rules-tests`](packages/rules-tests) | Emulator tests for the root [`firestore.rules`](../firestore.rules): every role, TV devices, and cross-org denial (A3).                                                        |
| [`apps/media-api`](apps/media-api)             | The portal's server: sign-up, TV pairing and unpairing (Node 24, Hono, Firebase Admin SDK). Media handling comes later.                                                        |

## Setup

You need:

- Node 24 (LTS). The version is in `.nvmrc`.
- pnpm 11.25.0. The version is pinned in `packageManager`, and `corepack enable` picks it up.
- Java 21, for the Firestore emulator.

```bash
cd admin-portal
corepack enable
pnpm install
```

`firebase-tools` is a dev dependency, so `pnpm exec firebase` works without a global install.

## Checks

```bash
pnpm typecheck        # tsc in every package
pnpm lint             # ESLint + Prettier
pnpm test             # unit tests: schemas, fixtures, encoding, claim logic, templates.json
pnpm test:emulator    # seed, claim, backfill, grant and web sign-in against throwaway emulators
pnpm check            # all of the above
```

- `pnpm test:emulator` runs `firebase emulators:exec --only auth,firestore --project demo-qms`.
  It starts the emulator, runs the tests and stops it.
- `demo-` project ids only exist in the emulator, so these tests can't touch a real project.
- The first run downloads the emulator jar into `~/.cache/firebase/emulators`.

## Run the portal

Against the emulators (no Firebase project needed). In one terminal, start the Auth and Firestore
emulators and Vite on http://localhost:5173, with `/api` pointed at the server below:

```bash
QMS_API_PROXY=http://127.0.0.1:8787 pnpm --filter @qms/web dev:emulator
```

In a second terminal, once the emulators are running, start the server against them:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
  GCLOUD_PROJECT=demo-qms PORT=8787 pnpm --filter @qms/media-api dev
```

Press **Continue with Google** and pick **Add new account** on the emulator's page: the server sets
up your account and you land on **Your TVs**. **Queues** lists, adds, edits, resets and
deletes the queues your TVs show. **Add a TV** opens the camera, or lets you type the
code a TV shows, and asks which establishment when the account has several. Admins and managers
get these three; admins also get **Establishments** (add one with its time zone, rename) and **People**,
where they invite an email as Admin, or as Manager of chosen establishments (copy or share the `/invite/{id}` link), change roles,
remove people and box sign-ins, and cancel invitations. **Your TVs** and **Queues** group by
establishment once there are several, and a TV can be moved between them. The name in the header
opens a menu to switch to another account you belong to, rename the establishment (admins, while the
account has one) or leave it. Operator accounts, platform admins and people who set a password on an invitation link use the email form on the sign-in page. Grant a
staff role from another terminal:

```bash
pnpm grant-platform-admin --email you@example.com
```

Against a real project, copy [`apps/web/.env.example`](apps/web/.env.example) to
`apps/web/.env.local`, fill in the web config, and run `pnpm --filter @qms/web dev`. Enable
**Google** and **Email/Password** sign-in in the Firebase console (and **Anonymous**, which the Android apps' TV pairing uses), and add the portal's domain to
**Authentication > Settings > Authorized domains**. Without the image's proxy (below), set
`VITE_FIREBASE_AUTH_DOMAIN` to `<project>.firebaseapp.com` in `.env.local`.

## Deploy

CI ([`admin-portal.yml`](../.github/workflows/admin-portal.yml)) builds
[`apps/web/Dockerfile`](apps/web/Dockerfile) on every run: the static build behind unprivileged
nginx on port 8080, with SPA fallback and `/healthz`. On `main` it pushes
`ghcr.io/<owner>/qms-admin-web:latest` (and `:sha-<commit>`), then calls the Coolify deploy webhook.

The image is the same for every environment. It reads its config at start from the `VITE_*`
env vars listed in [`.env.example`](apps/web/.env.example), so set them in the Coolify app.

One-time setup:

1. In Coolify, create an application of type **Docker image** from
   `ghcr.io/<owner>/qms-admin-web:latest`, port 8080, health check `/healthz`, and the `VITE_*`
   env vars. Give it registry credentials for GHCR, or make the package public.
2. In GitHub, add the repository secrets `COOLIFY_WEBHOOK` (the app's deploy webhook URL) and
   `COOLIFY_TOKEN` (a Coolify API token with deploy rights). Without `COOLIFY_WEBHOOK` the deploy
   job skips, so CI stays green.

### The public page

`/` shows a public page (what the app is, how to use it, the APK downloads) to signed-out visitors
and Your TVs to signed-in ones. The image's nginx redirects `/tv` and `/operator` to the latest
release's `queue-display-tv.apk` and `queue-operator.apk`, so they work from the first app release
that carries those fixed-name files. `/` is indexable; every other path sends
`X-Robots-Tag: noindex`. `apps/web/docker/check-image.sh <image>` checks a built image. Update the
fallback numbers in `apps/web/src/landing/fallback-apps.generated.ts` are written from the newest
release before each build (`apps/web/scripts/update-fallback-apps.ts`, run by `prebuild`).
Design: [`docs/design/2027-01-01-public-landing-page.md`](../docs/design/2027-01-01-public-landing-page.md).

### The phone app and sign-in domain

The portal is a PWA: it has a manifest, icons and a service worker (`vite-plugin-pwa`) that caches
the app shell only. Firestore, sign-in and `/api` traffic is never cached. Chrome offers to
install it, and on an iPhone use Share, then Add to Home Screen. The scanner decodes with
`barcode-detector`, whose WebAssembly decoder is bundled with the app, so it loads nothing from a
CDN.

Phones and installed apps sign in with Google by redirect, which only works when the sign-in
handler lives on the portal's own domain. The image therefore proxies `/__/auth/` to
`<project>.firebaseapp.com` and serves `/__/firebase/init.json` with the portal's host as
`authDomain`, from `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_API_KEY` and `VITE_FIREBASE_APP_ID`.
Leave `VITE_FIREBASE_AUTH_DOMAIN` unset so the app uses the portal's host. The image also proxies
`/api/` to the server when you set `API_UPSTREAM` (for example `http://qms-media-api:8080`, the
server's address inside Coolify's network). That adds the portal's nginx as a second proxy in front of
the server, so set the server's `TRUST_PROXY_HOPS` one higher than without it: `2` behind Coolify's proxy
alone, `3` with a CDN such as Cloudflare in front. Too low and its per-address pairing limit counts every
customer as one address. Without `API_UPSTREAM` `/api/` answers 503, and you can instead
route `/api` in Coolify's proxy as described under media-api.

In Google Cloud's OAuth client for the Firebase project, add
`https://<portal domain>/__/auth/handler` to the authorized redirect URIs.

Test it end to end with `pnpm --filter @qms/web test:e2e`. It starts the emulators and the server,
serves the production build and drives Chromium with a fake camera that shows the QR code of a
seeded pairing code. Install the browser once with
`pnpm --filter @qms/web exec playwright install chromium`.

## media-api

[`apps/media-api`](apps/media-api) is the server the browser cannot be. It checks the caller's
Firebase ID token (verified email only, never an anonymous box) and uses the Admin SDK to do what
the rules keep from browsers.

| Endpoint                                      | Who                          | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /healthz`                                | anyone                       | `ok`, without touching Firebase.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/account`                           | any verified sign-in         | Creates the caller's account: an org (named after them, `maxDevices` 3), a starter site with its default screen and one starter queue, then the `orgAdmin` claim and the `users/{uid}` mirror. Safe to repeat. The client must refresh its ID token afterwards. `409` if the sign-in already has a role, or (`pending_invite`) while an invitation waits for its address, unless the body has `ownAccount: true`. Also writes the caller's `members` doc. A person removed from (or who left) the account they signed up with gets a new account, never their old one back.                               |
| `POST /api/pair` `{code, siteId?}`            | account admin or manager     | Pairs the box that shows `code` (or the scanned `https://<portal>/pair/<CODE>` link) into `siteId` (an admin: any site of the account, the starter site when none is named; a manager: a site of theirs, and their only site when they name none), and writes the account's name on it, which the TV shows for 60 s. Refuses: codes older than 15 minutes (410), boxes of another account (409), an account at its TV limit (counted over every establishment) or suspended (403), unknown codes or a site that is not in the account (404), and the 11th try within an hour per account or per IP (429). |
| `POST /api/devices/{uid}/move` `{siteId}`     | account admin or manager     | Moves a box to another establishment of the account (a manager: between their own). The box's own layout screen goes and it shows the new site's default screen. Refuses a site outside the account (404), one the caller does not manage (403) and the site it is already in (400).                                                                                                                                                                                                                                                                                                                      |
| `POST /api/sites` `{name, timeZone}`          | account admin                | Adds an establishment with a `queues_only` default screen; at most 20 per account (409).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `DELETE /api/devices/{uid}`                   | account admin or manager     | Sends a box of the caller's account back to its pairing screen; a manager only a box of their sites (403 otherwise). Another account's box answers 404.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET /api/me`                                 | any verified sign-in         | The account in use (the token's claims), every account the person belongs to, and invitations waiting for their address.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `POST /api/me/active` `{orgId}`               | any verified sign-in         | Makes one of their memberships the one the claims describe. `403` for an account they are not in. Refresh the ID token afterwards.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `POST /api/invites` `{email, role, siteIds?}` | account admin                | Invites an address as `orgAdmin` or `manager` of `siteIds` (default: the starter site). Refuses a person already in the account (409). Each invite is Admin or Manager, chosen by the inviter (`role` is required). A second invite to the same address renews the pending one. 20 an hour per account (429). The id in the answer is the link token: share `/invite/{id}`.                                                                                                                                                                                                                               |
| `GET /api/invites/{id}`                       | the link                     | No sign-in. The establishment, who invites, the role and a masked email, or `expired`, `accepted`, `declined`, `cancelled`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `POST /api/invites/{id}/accept`, `/decline`   | the invited verified email   | Only a pending invite that has not expired (403 other address, 409 answered, 410 expired). Accepting writes the membership and makes it the one in use.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `DELETE /api/invites/{id}`                    | account admin                | Cancels a pending invite of the caller's account.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `PATCH /api/members/{uid}` `{role?, sites?}`  | account admin                | Changes a person's role or sites. The account always keeps an admin (409 `last_admin`). Revokes the person's sessions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `DELETE /api/members/{uid}`                   | account admin, or the person | Removes a person (an admin) or lets anyone leave. Never the last admin. Revokes their sessions and moves their claims to another account they belong to, or clears them.                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Errors are `{"error": "<code>", "message": "..."}`. The QR payload and its parser live in the
contract package (`pairingQrPayload`, `parsePairingQr`).

Settings, all environment variables:

| Variable                   | Default                         | Meaning                                                                                                                                                                                                                                                                                                                                         |
| -------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FIREBASE_PROJECT_ID`      | none (required)                 | Your Firebase project. Without it the server refuses to start, unless `FIRESTORE_EMULATOR_HOST` is set (local runs only).                                                                                                                                                                                                                       |
| `FIREBASE_SERVICE_ACCOUNT` | Application Default Credentials | The service account key as JSON, with the roles Firebase Authentication Admin and Cloud Datastore User. Set it as a secret.                                                                                                                                                                                                                     |
| `PORT`                     | `8080`                          | Port to listen on.                                                                                                                                                                                                                                                                                                                              |
| `TRUST_PROXY_HOPS`         | `1`                             | Reverse proxies in front of the server (Coolify's proxy is one; a CDN such as Cloudflare in front of it makes two, and the portal's nginx `API_UPSTREAM` route one more). The client IP for the pairing limit is that many hops from the right of `X-Forwarded-For`. `0` uses the socket. Too low counts every customer as the proxy's address. |
| `CORS_ORIGINS`             | empty                           | Comma-separated portal origins allowed to call `/api` cross-origin. Leave empty when the portal's own address proxies `/api` to this server.                                                                                                                                                                                                    |

The pairing limit (10 tries an hour per account and per IP) lives in the server's memory: run one
replica, and a restart resets it.

Run it locally against the emulators, then sign up and pair through the endpoints:

```bash
pnpm --filter @qms/media-api dev:emulator   # Auth + Firestore emulators and the server on :8080
pnpm --filter @qms/media-api test:emulator  # the endpoint tests on throwaway emulators
```

### One-time Coolify setup

CI builds [`apps/media-api/Dockerfile`](apps/media-api/Dockerfile) on every run. On `main` it pushes
`ghcr.io/<owner>/qms-media-api:latest` (and `:sha-<commit>`), then calls the deploy webhook.

1. In Firebase, create a service account key (Project settings, Service accounts) and keep the JSON.
2. In Coolify, create an application of type **Docker image** from
   `ghcr.io/<owner>/qms-media-api:latest`, port 8080, health check `/healthz`. Give it registry
   credentials for GHCR, or make the package public.
3. Add the settings above as environment variables. Put `FIREBASE_SERVICE_ACCOUNT` in as a secret.
4. Make the portal's address reach the server: route `/api` on the portal's domain to this
   application (a path rule in Coolify's proxy), or give it its own domain and set `CORS_ORIGINS`.
5. In GitHub, add the repository secret `COOLIFY_API_WEBHOOK` (this application's deploy webhook
   URL). It uses the same `COOLIFY_TOKEN` as the web deploy. Without `COOLIFY_API_WEBHOOK` the
   deploy job skips, so CI stays green.

## Seed the emulator

Start an emulator in one terminal. It keeps running until you stop it:

```bash
pnpm exec firebase emulators:start --only firestore --project demo-qms
```

Then seed it from another terminal:

```bash
pnpm seed
```

The seed writes every fixture in [`packages/contract/fixtures`](packages/contract/fixtures):

- 2 orgs, each with a site, 2 queues and a playlist of CDN test media; the Porto site has 2 screens and the Lisboa site 6 (its 2, plus one per queue layout);
- devices: two claimed boxes and **one unclaimed box** with pairing code `K7M3QX`;
- media library docs and users.

Seeding uses `set()`, so it is idempotent: run it again to reset those docs. By default it
targets `FIRESTORE_EMULATOR_HOST`, or `127.0.0.1:8080` if that's unset, with project `demo-qms`.

To seed a **dev** Firebase project instead, pass its id explicitly:

```bash
GOOGLE_APPLICATION_CREDENTIALS=~/keys/dev-sa.json pnpm seed --dev-project <dev-project-id>
```

The script refuses three things:

- the production project (`santos-1b6f6`);
- `demo-` ids;
- a real project while `FIRESTORE_EMULATOR_HOST` is set.

## Claim a box

This runs the contract's claim transaction, the same one `POST /api/pair` runs in media-api (browsers can no longer read pairing codes, so the portal does not run it itself):

1. read `pairingCodes/{code}`;
2. reject the code if its server `createdAt` is more than 15 minutes old;
3. check that the site and the screen exist;
4. set `orgId`, `siteId`, `screenId`, `name`, `updatedAt` and `updatedBy` on `devices/{uid}`;
5. delete the code.

The org comes from the site. A box that is already claimed can move within its org, but not to
another org.

```bash
pnpm seed claim K7M3QX site_porto_3fKq scr_lobby_left_Q2mz --name "Box 1 (entrance)"
```

- `--name` defaults to the box's current name, or `TV <code>` if it has none.
- `--by <uid>` sets `updatedBy` (default `script:seed`).
- `--dev-project <id>` works as it does for the seed.

A real TV (TV milestone M7) shows its own code, so claim that code instead of `K7M3QX`. To make a
fresh code for the seeded unclaimed box, for example after the seeded one has expired:

```bash
pnpm seed pairing-code                 # random code for tvUnclaimed01uidCCCCCCCCCC
pnpm seed pairing-code --uid <uid> --code ABC234
```

Errors exit with code 1 and a reason: `code_not_found`, `code_expired`, `site_not_found`,
`screen_not_found`, `device_not_found`, `device_in_other_org` or `invalid_document`.

## Backfill `orgId` + `siteId` on existing queues

Flutter-era `queues` docs have no `orgId` or `siteId`. TVs filter queues by `siteId`, so those
docs must be backfilled before TVs go live (TV invariant 6, C10).

The script only sets `orgId`, `siteId`, `updatedAt` and `updatedBy`. It never touches `number`
or the other legacy fields, and it never overwrites a different existing value: that case is a
conflict, and the script exits with code 1.

It is a **dry run by default**:

```bash
pnpm backfill:queues --org <orgId> --site <siteId>                       # emulator, dry run
pnpm backfill:queues --org <orgId> --site <siteId> --project <id>        # real project, dry run
pnpm backfill:queues --org <orgId> --site <siteId> --project <id> --apply
```

Options:

- `--queue <id>`, repeatable, limits the run to those queues.
- `--allow-missing-site` applies even if `sites/<siteId>` doesn't exist yet. The site still has
  to be created before TVs use it.
- `--by <uid>` sets `updatedBy`.
- `--production` is required on top of `--project santos-1b6f6`.

The report also lists legacy fields that each queue is missing, which make the Flutter mapper throw.

## Backfill `members` for existing accounts

Shared management keeps one `members/{orgId}_{uid}` doc per person and account
(`docs/design/2027-01-01-establishments-and-invites.md`). Accounts made before it have role claims
but no membership. The script writes one per role claim (Admin, Manager or operator; a platform admin
has none), and renames a site still called "Main site" to its account's name. It reads the Auth
claims, never changes an existing membership, and is safe to run again. **Dry run by default:**

```bash
pnpm backfill:members                                                 # emulator, dry run
pnpm backfill:members --project <id> [--production]                   # real project, dry run
pnpm backfill:members --project <id> [--production] --apply
```

A production project id needs `--production`. The grant scripts (`grant-operator`, `grant-org-admin`) write the membership themselves. A site is left alone when its account has two sites
with that name.

## Audit production queues before the operator cutover

Read-only: lists the `queues` docs that will look or behave differently on the native operator
app (text colour, video URL kind, missing `orgId`/`siteId`, defaulted fields). It needs an
explicit project, or `FIRESTORE_EMULATOR_HOST` for the emulator, and never writes.

```bash
pnpm audit:pre-cutover --project <id>          # table; exit 1 when a queue needs attention
pnpm --silent audit:pre-cutover --project <id> --json   # machine-readable (no pnpm banner)
```

`scripts/pre-cutover-audit.sh` at the repo root runs the same thing from any directory. How to
read the result: [`docs/operator/DEPLOY.md`](../docs/operator/DEPLOY.md), section 3. The checks
are in `packages/contract/src/audit/`; a new report section is one more entry in `AUDIT_SECTIONS`
(`src/admin/audit.ts`).

## Grant the first platform admin

Roles are custom claims (`role`, `org`, `sites`), mirrored into `users/{uid}`. Until `media-api`
(A4) manages roles, this one-off script makes an existing user a platform admin. The user must
have signed in to the portal once, so their Auth account exists.

```bash
pnpm grant-platform-admin --email you@example.com                     # Auth + Firestore emulators
FIREBASE_SERVICE_ACCOUNT="$(cat ~/keys/sa.json)" \
  pnpm grant-platform-admin --email you@example.com --project <id>   # a real project
```

- `--uid <uid>` instead of `--email` looks the user up by uid.
- Credentials: the service account JSON in `FIREBASE_SERVICE_ACCOUNT`, or a key file path in
  `GOOGLE_APPLICATION_CREDENTIALS`.
- The production project (`santos-1b6f6`) also needs `--production`.
- The script keeps the user's other claims and is idempotent. The user picks up the role on
  their next token refresh: **Check again** on the portal's "no access" page.

## Create operator accounts

A box normally joins an account by pairing in the portal; `grant-operator` creates the
email/password accounts for boxes that cannot pair, which sign in with: verified
email, claims `{role: 'operator' | 'manager', org, sites}`, and the `users/{uid}` mirror. Backfill
the site's queues first. Details and options, and `pnpm grant-org-admin` (makes an existing account the admin of a
hand-made org so its boxes can pair), are in
[`docs/operator-accounts.md`](../docs/operator-accounts.md).

```bash
pnpm grant-operator --email porto@example.com --org <orgId> --site <siteId> --dry-run
pnpm grant-operator --email porto@example.com --org <orgId> --site <siteId>   # Auth + Firestore emulators
```

## Contract rules of thumb

- [`packages/contract/fixtures/README.md`](packages/contract/fixtures/README.md) defines the JSON
  encoding for timestamps, `serverTimestamp()` and int vs double. The TV's fixture loader mirrors it.
- The template list the portal offers comes from
  [`android-tv/contract/templates.json`](../android-tv/contract/templates.json) (C6). The TV app
  owns that file, and `pnpm test` validates it.
- Schemas are strict for portal-owned docs (an unknown key is an error) and loose for what the TV
  reports (`devices.info`, `devices.status`) and for reading legacy `queues`.
- `checkReferences()` checks what the rules can't: screens use queues and playlists of their own
  site and org, devices point at screens of their site, and ids are unique across orgs.

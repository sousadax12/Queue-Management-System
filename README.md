# Queue Management System

Queue Management System runs a queue for a counter or a waiting room. Staff call the next number
from an operator device, and the queue's numbers and media show on TV screens. A web admin portal
sets up sites, queues, screens and staff access. The data lives in Firebase (Auth and Firestore).

![The operator home screen on an Android TV emulator](docs/screenshots/o4-operator-home-tv-emulator.png)

More screenshots are in [`docs/screenshots`](docs/screenshots).

## Components

| Component | What it is | Read more |
| --- | --- | --- |
| Admin portal | Web app (Vite, React, TypeScript) for queues, sites and access, with the Firestore contract and rules tests | [`admin-portal/README.md`](admin-portal/README.md) |
| Android TV | Native Android TV apps: the display that shows the queues, and the operator app that calls the next number | [`android-tv/README.md`](android-tv/README.md) |
| Releases and deploy | Signed operator and display APKs, and how a release is installed on a box | [`docs/operator/DEPLOY.md`](docs/operator/DEPLOY.md) |
| Firestore rules | Access rules for the data, in [`firestore.rules`](firestore.rules), tested by the admin portal's rules tests | [`admin-portal/README.md`](admin-portal/README.md) |
| Flutter app (legacy) | The first version, in `lib/`, `android/`, `ios/` and `web/`. The native apps replace it, and it stays in use only on boxes not yet cut over | [`docs/operator/DEPLOY.md`](docs/operator/DEPLOY.md), section 3 |

Design notes for each part are in [`docs/design`](docs/design).

## Quick start with the emulators

This runs everything against local Firebase emulators. It needs no Firebase project and never
touches a real one.

Install Node 24 (see `admin-portal/.nvmrc`), pnpm 11.25.0 (`corepack enable` picks it up),
`firebase-tools` (`npm install -g firebase-tools`), Java 21 for the Firestore emulator, and Android
Studio with JDK 17 for the Android apps.

1. Start the Auth and Firestore emulators from the repository root:

   ```bash
   firebase emulators:start --only auth,firestore --project demo-qms
   ```

2. In another terminal, run the admin portal's Vite server in emulator mode against the emulators
   from step 1. It opens at http://localhost:5173:

   ```bash
   cd admin-portal
   corepack enable
   pnpm install
   pnpm --filter @qms/web exec vite --mode emulator
   ```

3. To run the TV display or the operator app on an Android emulator, start a TV AVD and install a
   debug build that points at the emulators. From an Android emulator the host machine is
   `10.0.2.2`:

   ```bash
   cd android-tv
   ./gradlew installDebug -PfirebaseEmulatorHost=10.0.2.2
   ```

   The steps for the operator app, a real box and the emulator's keyboard are in
   [`android-tv/README.md`](android-tv/README.md).

Debug builds without `-PfirebaseEmulatorHost` talk to the production Firebase project. Use the flag
for any local work.

## Run your own

A fork runs on its own Firebase project. These values name the project and the release channel, so
a fork changes each one:

**Firebase client config (6 files).** Each one holds the client keys of one Firebase app. Replace
them with the files from your own project:

- `android/app/google-services.json`, the Flutter Android app
- `android-tv/app/google-services.json`, the TV display app
- `android-tv/operator/google-services.json`, the operator app
- `ios/Runner/GoogleService-Info.plist`, the Flutter iOS app
- `ios/firebase_app_id_file.json`, the Flutter iOS app's project and app IDs
- `lib/firebase_options.dart`, the Flutter app's options

The Firebase client keys are public by design. They identify the project and do not grant access:
Firestore rules and Firebase Authentication decide who can read and write. See [`SECURITY.md`](SECURITY.md).

**Project ID.** The Firestore rules workflow deploys to the project in the repository variable
`FIREBASE_PROJECT_ID`. Set it to your project, or the workflow falls back to the upstream project.

**Release feed.** `releasesFeedUrl` in [`android-tv/gradle.properties`](android-tv/gradle.properties)
is the GitHub Releases API URL the self-updater reads. Point it at your repository.

**Portal address.** `portalUrl` in the same file is the customer portal's address. A box that is not
paired shows a QR code of `<portalUrl>/pair/<CODE>` and the code. Point it at your own portal.

**Anonymous sign-in.** Pairing needs the **Anonymous** provider enabled in your Firebase project
(Authentication > Sign-in method), for both Android apps. With it off, a box shows "Can't get a pairing code".

**Release signing (repository secrets).** The release workflow signs both APKs with one key. Create
your own key and add its four secrets, as described in
[`docs/operator/DEPLOY.md`](docs/operator/DEPLOY.md), section 1:

- `OPERATOR_KEYSTORE_BASE64`, `OPERATOR_KEYSTORE_PASSWORD`, `OPERATOR_KEY_ALIAS`, `OPERATOR_KEY_PASSWORD`

**Deploy secrets (optional).** Without these the matching job passes and deploys nothing:

- `FIREBASE_SERVICE_ACCOUNT`, to deploy the Firestore rules on `main`: a service account key as
  JSON, whose account has the roles Firebase Rules Admin and Service Usage Viewer on the project
- `COOLIFY_WEBHOOK` and `COOLIFY_TOKEN`, to trigger the admin web deploy on `main`

The app IDs (`pro.joaosousa.*`) are unchanged in this repository. A fork that publishes its own
apps must also change them, and register them in its Firebase project.

## CI

Every pull request and every push to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
Its `Detect changes` job looks at the changed paths and calls only the suites that cover them:

| Suite | Workflow | Runs when these change |
| --- | --- | --- |
| Admin portal | `admin-portal.yml` | `admin-portal/**`, `android-tv/contract/**` |
| Android TV | `android-tv.yml` | `android-tv/**`, the shared contract fixtures and schemas |
| Flutter app | `build-apk.yml` | anything outside `android-tv/`, `admin-portal/` and `docs/` |
| Firestore rules | `firestore-rules.yml` | `firestore.rules`, `firebase.json`, rules tests, the contract package, the pnpm lockfile |

A change to a suite's own workflow file, or to `ci.yml`, also runs it. Running CI by hand
(`workflow_dispatch`) runs every suite.

The last job, **`CI gate`**, always runs. It fails if any suite failed or was cancelled and
passes when the rest succeeded or were skipped. Branch protection on `main` requires only
`CI gate`, so add new suites to `ci.yml` (and to the gate's `needs`) rather than as
standalone workflows. Deploys (the admin web image to GHCR, the Coolify webhook and the
Firestore rules) still run only on `main`, and only when their secrets are set.

## Releases

A merge to `main` that changes the Android apps (`android-tv/`, except Markdown files) publishes
a GitHub Release by itself:
[`.github/workflows/operator-release.yml`](.github/workflows/operator-release.yml) builds both
signed APKs, picks the next version from the Conventional Commits since the last release
(breaking change → major, `feat` → minor, anything else → patch), creates the
`operator-v<version>` tag and attaches, each with its SHA-256:

- `queue-operator-<version>.apk`: the operator app (`android-tv/operator`).
- `queue-display-tv-<version>.apk`: the TV display app (`android-tv/app`).
- `queue-operator.apk` and `queue-display-tv.apk`: byte-identical copies of the two above with
  fixed names, so `https://github.com/sousadax12/Queue-Management-System/releases/latest/download/queue-display-tv.apk`
  always gives the newest release that is not a pre-release. Each has a `.sha256` too.

Both are signed with the same key, from the four `OPERATOR_*` signing secrets; without them the
run passes and publishes nothing. The one-time key setup, manual tags and installing a release on a
box are in [`docs/operator/DEPLOY.md`](docs/operator/DEPLOY.md).

## Contributing

Bug reports, feature requests and pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md)
first: it covers the setup and tests for each part, the commit format and the contributor agreement.
Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md). Report a security problem
privately, as [`SECURITY.md`](SECURITY.md) describes.

## Licence

The code is licensed under the Apache License, Version 2.0. See [`LICENSE`](LICENSE). The
third-party material in the project, and its copyright notices, are listed in [`NOTICE`](NOTICE).

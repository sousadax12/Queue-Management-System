# Contributing

Thanks for helping. This guide covers how to set up each part of the project, run its checks,
write commits and get a change merged.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report a security
problem privately, as described in [`SECURITY.md`](SECURITY.md), not in a public issue.

## Before you start

1. Open an issue for a bug or a feature first, unless the change is small and obvious.
2. Fork the repository and create a branch from `main`.
3. Keep one change per pull request.
4. Sign the contributor agreement (below) once. The first pull request asks you to do it.

## Set up and test each part

The repository has three parts you can build on their own. Each one's README has the details.

### Admin portal (`admin-portal/`)

Node 24 (see `.nvmrc`), pnpm 11.25.0 (`corepack enable`) and Java 21 for the Firestore emulator.

```bash
cd admin-portal
corepack enable
pnpm install
pnpm check       # typecheck, lint, unit tests and emulator tests
```

`pnpm test:emulator` starts the Auth and Firestore emulators itself. Its tests use the `demo-qms`
project, so they never touch a real Firebase project. The full notes are in
[`admin-portal/README.md`](admin-portal/README.md).

### Firestore rules (`firestore.rules`)

The rules are tested by `admin-portal/packages/rules-tests` against the emulator. Run them with
the admin portal's `pnpm test:emulator`. If you change a rule, add or update a test for it in the
same pull request.

### Android apps (`android-tv/`)

JDK 17 and the Android SDK, with `ANDROID_HOME` set or `sdk.dir` in `android-tv/local.properties`.

```bash
cd android-tv
./gradlew lint testDebugUnitTest verifyRoborazziDebug assembleDebug
```

`verifyRoborazziDebug` checks the screenshot goldens in `*/src/test/screenshots`. If a change
alters a screen on purpose, record the new goldens in the same pull request. The full notes,
including running on an emulator, are in [`android-tv/README.md`](android-tv/README.md).

### Flutter app (legacy)

The Flutter app in `lib/` is the first version and is being replaced by the Android apps. Changes
to it are still welcome when they fix a bug that people on a box still see. It builds with the
Flutter version pinned in `.github/workflows/build-apk.yml`:

```bash
flutter pub get
flutter build apk --debug --no-tree-shake-icons
```

## Commits and pull requests

Write commit messages in the [Conventional Commits](https://www.conventionalcommits.org) format:

```
type(scope): short summary
```

The type says what the change does. The release workflow reads these messages to pick the next
version of the Android apps:

- `feat` adds a feature: the next release is a minor version.
- `fix`, `perf` and other types: the next release is a patch version.
- A `!` after the type, or a `BREAKING CHANGE:` footer: the next release is a major version.

Only commits that change `android-tv/` produce a release, so pick the type and scope that say what
the change does for the people using it. Use the existing scopes in the history, such as `android-tv`,
`operator`, `admin-portal` or `scripts`.

Use the pull request template. Describe what changed and why, list the checks you ran and attach a
screenshot when a screen changed.

## The CI gate

Every pull request runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml). It calls only the
suites that cover the paths you changed, and it ends with the **`CI gate`** job. The gate is the one
check that `main` requires. It fails when any suite that ran failed or was cancelled.

A new suite goes into `ci.yml` and into the gate's `needs`. Do not add it as a separate required
workflow.

## Contributor agreement

Contributions are accepted under a signed agreement. The agreement lets the project owner keep
offering the project under other licences later, so the project can change its licence without
asking every contributor again. You keep the copyright to your contribution.

The agreement text is below. The first time you open a pull request, the CLA Assistant bot comments
on it. Reply with the sentence it asks for to sign. You sign once, and it covers every later pull
request.

> **Contributor License Agreement (summary).** By signing, you confirm that:
>
> 1. You wrote each contribution you submit, or you have the right to submit it.
> 2. You keep your copyright in your contributions.
> 3. You grant the project owner, João Sousa, and everyone who receives the project, a perpetual,
>    worldwide, non-exclusive, royalty-free, irrevocable licence to use, reproduce, modify,
>    distribute and sublicense your contributions. The licence includes the right to offer the
>    project under other licence terms, including commercial ones.
> 4. Your contributions come with no warranty, and you have told the project about any third-party
>    code or licence in them.

The signatures are kept in the `cla-signatures` branch. The bot's workflow is
[`.github/workflows/cla.yml`](.github/workflows/cla.yml).

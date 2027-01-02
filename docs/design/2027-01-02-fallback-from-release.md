# Design: the public page's fallback numbers come from the release

## Status

**Accepted (2027-01-02). Built.** QUMS-71 asked to stop hand-editing the fallback version and
sizes in `apps/web/src/landing/release.ts` with each app release. The work follows the public page
([`2027-01-01-public-landing-page.md`](2027-01-01-public-landing-page.md), epic
[#90](https://github.com/sousadax12/Queue-Management-System/issues/90)), which kept a build-time
fallback for when GitHub cannot be read.

## Context

- The download buttons read `releases/latest` from GitHub's API in the browser. When that fails,
  they show `FALLBACK_APPS`: a version and a byte count per app.
- The numbers were typed by hand, and had already drifted: the committed 14.9 MB and 15.1 MB were
  not the published 14 892 090 and 15 114 481 bytes of `operator-v2.7.0`.
- Release publishing runs in `.github/workflows/operator-release.yml`, which commits nothing back
  to `main`. Any update from the release therefore has to happen in a later build.

## Choices

| Question | Choice |
| --- | --- |
| Where the numbers come from | The newest release, read from the same API the page calls. A release's files are found by the same rule as `parseRelease`: the fixed name, else the versioned name |
| When they are written | Before each build of the web app, through npm's `prebuild` hook. The Docker image builds the app the same way, so a portal build picks up the newest release. The alternative, a workflow step that commits to `main` after each release, is not built: it pushes to the protected branch and starts a run of its own |
| If GitHub cannot be read | The file already in place is kept and the build goes on with a warning. A build must not fail because GitHub is down, and the numbers are only a stale-tolerant fallback |
| What is stored in git | The generated file, `src/landing/fallback-apps.generated.ts`, as the last written values, so that a fresh checkout typechecks and an offline build still has numbers |
| Which code reads the release | The same `parseRelease` and `LATEST_RELEASE_API` as the page, imported by the script, so the build and the browser cannot disagree on a name |

## Pieces

1. `apps/web/scripts/update-fallback-apps.ts`: fetches the newest release and writes the generated
   file only when its text changes. It runs as `prebuild` and as a plain `node` command.
2. `apps/web/src/landing/release.ts` re-exports the generated numbers as `FALLBACK_APPS`, so the
   page and its tests keep their import.
3. `apps/web/test/fallback-apps.test.ts`: a release fixture becomes the file's exact text; a refused
   request keeps the file; an unchanged release leaves it alone.

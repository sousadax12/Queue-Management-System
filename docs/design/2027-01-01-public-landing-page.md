# Design: a public page that explains the app and offers the TV app download

## Status

**Accepted (2027-01-01). Both pieces built.** The owner asked for a public page that
explains what the application is, how it is used and where to download the TV app, with a login
button that leads to the admin portal to register. The epic is
[#90](https://github.com/sousadax12/Queue-Management-System/issues/90). The work is two pieces,
because the short TV address works only once a release carries a file with a fixed name.

## Context

- The portal already answers at `/` and sends signed-out visitors to `/sign-in`. Google sign-in
  creates an account with a starter site, one queue and a 3-TV limit. No public page or download
  link exists.
- Every `operator-v<version>` release carries `queue-display-tv-<version>.apk` and
  `queue-operator-<version>.apk`. The names carry the version, so no download link stays the same.
  `releases/latest/download/<name>` works only for a file with a fixed name.
- Numbers are called from the operator app on a counter box; the portal's Queues page can only
  reset a number.
- The live root sends `noindex`.

## Choices

| Question | Choice |
| --- | --- |
| Design | 1 Portal: the portal's own light Mantine look, everything in one scroll (hero with TV tiles, how it works in four steps, six features, install cards, Downloader steps, footer). Waiting room (dark, TV-like) and Guide (numbered steps with screens) were the other two designs |
| Where it lives | The portal, at the portal's address for signed-out visitors, keeping the earlier choice of one web app. The alternative, a separate static site with its own image and DNS record, is not built |
| Apps offered | Both: the TV display app first, the operator app beside it |
| Language | Portuguese with an English switch; the portal behind Entrar stays English |
| Short addresses | `/tv` and `/operator` on the portal answer a 302 to `releases/latest/download/queue-display-tv.apk` and `queue-operator.apk` |
| Fixed-name files | The release workflow attaches byte-identical copies of the versioned APKs under fixed names, each with a `.sha256` |

## Caveats

- The display app updates itself only on Android 12 or newer, with two permissions given through
  adb. A TV installed from the page stays on its version until someone gives them.
- The short address works only from the first app release after piece 1 merges: merging piece 1
  publishes nothing, the next merge that changes `android-tv/` releases the copies.

## Pieces

1. **stable-apk-names** (`ci(operator)`, [#91](https://github.com/sousadax12/Queue-Management-System/issues/91)):
   built. `operator-release.yml` copies `queue-operator-<version>.apk` and
   `queue-display-tv-<version>.apk` to `queue-operator.apk` and `queue-display-tv.apk`, checks the
   copies byte for byte and writes a `.sha256` for each, all uploaded with the release. The update
   manifests name the versioned files, and neither the self-updater (it takes the file named in the
   manifest) nor `scripts/adb-install-latest.sh` (it builds the versioned name) reads the copies.
   Checked by a `workflow_dispatch` run that publishes nothing and shows both copies in `dist`.
2. **public-page** (`feat(admin-portal)`, [#92](https://github.com/sousadax12/Queue-Management-System/issues/92)),
   built:
   a signed-out visitor at `/` sees design 1 and a signed-in one lands on Your TVs with no flash;
   Entrar and Criar conta open `/sign-in`. nginx sends `/tv` and `/operator` with a 302 to the
   latest files, `/` is indexable and every other path sends `X-Robots-Tag: noindex`. Version and
   size come from GitHub's latest-release API, with a build-time fallback. The look is the Mantine
   theme with no web fonts, analytics or cookies. Unit tests for signed-out and signed-in `/`, a
   check of the `/tv` redirect, screenshots at 1280 and 390 px. Before merging, check that the fixed
   file exists on the latest release.

## How piece 2 works

- `AppRouterView` draws `LandingPage` instead of the router when the visitor is signed out and the
  path is `/`. Nothing is drawn until the sign-in state is known (the loader), so a signed-in
  visitor never sees the page, and the router's guards do not run for the page, so they cannot
  send the visitor on to `/sign-in`. Entrar and Criar conta push `/sign-in`.
- `docker/nginx.conf`: `location = /tv` and `= /operator` answer a 302 to the latest release's
  fixed-name files; `location = /` serves the page without `X-Robots-Tag`; every other location
  sends `X-Robots-Tag: noindex`. The `noindex` meta tag is gone from `index.html` for the same
  reason. The service worker's navigation fallback skips `/tv` and `/operator`.
- `docker/check-image.sh` checks a built image for all of it and runs in CI's image job.
- Download buttons read `releases/latest` from GitHub's API in the browser and fall back to the
  numbers in `src/landing/fallback-apps.generated.ts`, which the build writes from the newest release
  ([2027-01-02-fallback-from-release.md](2027-01-02-fallback-from-release.md)).
- The page has no web fonts, third-party scripts, analytics or cookies; the only outside request
  is that API call.
- The install steps use the menu names of an Android 14 TV emulator: Settings, Apps, Security &
  Restrictions, Unknown sources (a list of apps with an allow switch) and Settings, Apps, Special
  app access, Display over other apps. Both can be set from the TV's own Settings, so the
  self-updater's two permissions are an optional last step on the page.

## Out of scope

A separate site, designs 2 and 3, other languages, a download counter.

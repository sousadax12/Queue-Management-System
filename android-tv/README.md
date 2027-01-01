# Queue Display for Android TV

Native Android TV signage app that will replace the display part of the Flutter app.
The design and milestones are in [`docs/design/2026-11-15-android-tv-display.md`](../docs/design/2026-11-15-android-tv-display.md).

The same build also holds the native **operator app** (`:operator`), which will replace the Flutter operator app.
See [Operator app](#operator-app) and [`docs/design/2026-11-21-native-operator-app.md`](../docs/design/2026-11-21-native-operator-app.md).

- App ID: `pro.joaosousa.queuedisplay.tv` (installs beside the Flutter app)
- Signed release APKs (`queue-display-tv-<version>.apk`) are attached to every [GitHub Release](https://github.com/sousadax12/Queue-Management-System/releases), next to the operator app's; see [`docs/operator/DEPLOY.md`](../docs/operator/DEPLOY.md), "Cut a release". Debug builds are `0.1.0 (1)`; a release build gets the release's version and a `versionCode` of 1000 or more.
- `minSdk 26`, `targetSdk 35`, `compileSdk 37`
- Kotlin + Jetpack Compose for TV (`androidx.tv:tv-material`), Hilt, single activity (`DisplayActivity`)

## Modules

| Module | What lives there |
|---|---|
| `:app` | `DisplayActivity`, the Hilt application and app-wide bindings. The unclaimed box's pairing screen. Later: boot receiver, kiosk and diagnostics UI. |
| `:domain` | Pure Kotlin/JVM, no Android dependency: models, repository interfaces and logic (`ObserveDisplay`; later the scheduler, sync planner, chime detector, ...). |
| `:data` | Firestore mappers and repositories (M2), the RSS headline feed for the ticker (`RssHeadlineRepository`), the crash-report context (`CrashReporter`) and the pairing session (`PairingSession`). Later: media cache and prefetch. |
| `:ui` | Theme, the pairing screen and its QR code (ZXing core, encode only), templates (`ScreenTemplates`, the queue layouts), zones (`QueueTile` with its Font Awesome icon, `ClockZone`, `TickerZone`) and previews. Depends on `:domain`, never on `:data`. |
| `:operator` | The operator app: email/password sign-in, the claim-based session (`OperatorSession`) and its screens. Uses `:domain`, `:data` and `:ui`. |
| `:update` | The self-updater both apps share: the release feed, the download and its SHA-256 check, the hand-over to `PackageInstaller`, and the receiver that reopens an app after its update. Its manifest adds the install permissions to both apps. |

Versions live in [`gradle/libs.versions.toml`](gradle/libs.versions.toml).

## Requirements

- JDK 17 or newer (CI uses 17).
- Android SDK with `ANDROID_HOME` set, or `sdk.dir` in `android-tv/local.properties`.
  Android Studio sets this up. Missing SDK platforms are downloaded on the first build if the licences are accepted.

## Build and test

From this directory:

```bash
./gradlew lint testDebugUnitTest verifyRoborazziDebug assembleDebug
```

CI runs the same command from this directory (`.github/workflows/android-tv.yml`). From the repo root, use `android-tv/gradlew -p android-tv ...`.

- `:domain` tests run on the JUnit Platform. `testDebugUnitTest` is an alias for its `test` task.
- `:app`, `:ui` and `:operator` tests run on Robolectric (Android SDK 35).
- The debug APKs are written to `app/build/outputs/apk/debug/app-debug.apk` and `operator/build/outputs/apk/debug/operator-debug.apk`.
- Reports: `*/build/reports/` (lint and tests).
- Screenshot goldens ([Roborazzi](https://github.com/takahirom/roborazzi), Robolectric native graphics) live in `ui/src/test/screenshots` and `operator/src/test/screenshots`.
  After an intended UI change, re-record them with `./gradlew recordRoborazziDebug` and review the PNGs in the diff.
  A failed `verifyRoborazziDebug` writes `*_compare.png` diffs to `*/build/outputs/roborazzi/` (CI uploads them with the reports).
- The queue icons use Font Awesome 7 Free Solid (`ui/src/main/res/font/fa_solid_900.otf`, SIL OFL 1.1), the same file `font_awesome_flutter` 11.0.0 ships.
  Its licence is bundled in the APKs as `assets/licenses/font-awesome-free.txt`.

## Firestore contract

The TV reads `devices/{uid}`, `sites/{siteId}`, its screen, its playlist and `queues where siteId == <its site>`.
The contract is [`admin-portal/packages/contract`](../admin-portal/packages/contract) (zod schemas, golden fixtures, seed and backfill scripts) and the design doc's "Interface with the admin portal".

- Mapping is manual (`:data`, `mapping/`), never `toObject()`. Every number is read through `Number`, colours stay `Long`, and a bad or missing field falls back to the defaults in the `:domain` models (`QueueDefaults` mirrors the contract's `QUEUE_DEFAULTS`).
- Wrong types, unknown templates, and dropped playlist items or renditions are logged once under the `QueueDisplay` tag as `Contract: <doc path>.<field>: <problem>`. A screen whose template is missing or unknown shows `queues_only` and carries `Screen.templateFallback`; a known template this app does not draw yet (the media ones) is drawn as `queues_only` without a report.
- The video layouts (`queues_video`, `featured_video`, `video_strip`) play the spotlight queue's `videoURL` in `LegacyVideoZone`. Direct video files are cached in `filesDir/video-cache` (up to 1 GB), so a looping file plays offline after one full play; YouTube is never cached. A file replaced at the same link keeps playing the cached copy, so a changed video needs a new link. Design: [`docs/design/2027-01-01-queue-videos.md`](../docs/design/2027-01-01-queue-videos.md).
- The mapper tests load the contract's fixtures directly (`ContractFixtures`), so CI also runs when `admin-portal/packages/contract/fixtures/**` or `src/schemas/**` changes.

## Run against the Firestore emulator

Debug builds talk to the Firebase emulators when built with `-PfirebaseEmulatorHost=<host>`. They then use the emulator project `demo-qms`, the same one the contract's seed writes to, and never touch the real project. Release builds ignore the property.

You need Node 24+, pnpm and `firebase-tools`. All `pnpm` commands below run from `admin-portal/`.

1. Start the Auth and Firestore emulators from the repo root. They load `firestore.rules` and use the ports in `firebase.json`:

   ```bash
   firebase emulators:start --only auth,firestore --project demo-qms
   ```

2. Seed the contract fixtures (two orgs, sites, screens, queues, playlists and devices):

   ```bash
   pnpm install && pnpm seed
   ```

3. Build and launch the app. From an Android emulator the dev machine is `10.0.2.2`:

   ```bash
   ./gradlew installDebug -PfirebaseEmulatorHost=10.0.2.2
   ```

   ```bash
   adb shell am start -n pro.joaosousa.queuedisplay.tv/.DisplayActivity
   ```

   On a real box, run `adb reverse tcp:8080 tcp:8080` and `adb reverse tcp:9099 tcp:9099` and build with `-PfirebaseEmulatorHost=127.0.0.1`.

4. The box signs in anonymously, creates its `devices/{uid}` doc and shows the **pairing screen**: a QR code of `<portalUrl>/pair/<CODE>` beside the code, split 3+3, and where to type it. Under the rules it can read nothing else until it's claimed. The address in the QR code is the `portalUrl` Gradle property ([`gradle.properties`](gradle.properties)); on an emulator pass `-PportalUrl=http://localhost:5173` (plain http is accepted only for localhost) and run `adb reverse tcp:5173 tcp:5173`. Claim it from the portal or its server (`POST /api/pair`) with the code on the screen, or the way the seed script does:

   ```bash
   pnpm seed claim <CODE> site_porto_3fKq scr_lobby_left_Q2mz
   ```

   The code rotates every 14 minutes. After 2 hours unpaired the box stops writing codes and shows **Press OK for a new pairing code**.
   Within a second or two of being claimed the screen draws its template (a box on the site's default screen shows the grid) with every queue of the site and its live number. A box paired through the portal's server also names the account it was added to, for 60 seconds.

5. Change a number and watch it update. The Flutter operator does this in real use. Against the emulator, an `owner` token skips the rules:

   ```bash
   curl -s -X PATCH -H "Authorization: Bearer owner" -H "Content-Type: application/json" "http://127.0.0.1:8080/v1/projects/demo-qms/databases/(default)/documents/queues/q_balcao_a_P4tc?updateMask.fieldPaths=number" -d '{"fields":{"number":{"integerValue":"43"}}}'
   ```

Flutter-era queues without `orgId`/`siteId` are invisible to boxes until they're backfilled. The contract's backfill sets both (a dry run unless `--apply`; see `scripts/backfill-queues.ts` for real projects):

```bash
pnpm backfill:queues --org <orgId> --site <siteId>
```

## Crash reporting

Both apps report crashes and ANRs to [Firebase Crashlytics](https://firebase.google.com/docs/crashlytics) in the project of their `google-services.json`.
The SDK comes in through `:data`; `:app` and `:operator` apply the Crashlytics Gradle plugin.

- **Release builds send reports; debug builds don't.** The switch is the manifest's `firebase_crashlytics_collection_enabled`, set per build type in each app's `build.gradle.kts`. Tests and CI's debug APKs therefore send nothing.
- A report carries the Firebase Auth uid as its user id (`DataModule`): the box's device id on the TV app, the operator's account on the operator app, or the box's pairing identity when no operator is signed in (`OperatorFirebaseModule`). No email is sent.
- Contract issues (`Contract: <doc path>.<field>: <problem>`) are added as breadcrumbs, so a crash right after a bad document says which one.
- Nothing is uploaded at build time: there is no R8, so no mapping file, and the release workflow needs no extra secret.
- Crashlytics always belongs to the real project. A debug build made with `-PfirebaseEmulatorHost` still keeps Auth and Firestore on the emulators.

Reports are in the Firebase console under **Crashlytics**, one app per `applicationId`. A crash is uploaded when it happens or, failing that, on the next launch.

### Check it end to end

Build a debug APK that does send reports, crash it from `adb`, and open it again:

```bash
./gradlew :operator:installDebug -PcrashlyticsCollection=true -PfirebaseEmulatorHost=10.0.2.2
```

```bash
adb shell setprop log.tag.FirebaseCrashlytics DEBUG
```

```bash
adb shell am start -n pro.joaosousa.queue_management_system/pro.joaosousa.queuedisplay.operator.OperatorActivity
```

```bash
adb shell am crash pro.joaosousa.queue_management_system
```

`adb logcat -s FirebaseCrashlytics` then shows `Crashlytics report successfully enqueued to DataTransport`, and the crash (`CrashedByAdbException: shell-induced crash`) appears in the console a few minutes later.
For the TV app, use `:app:installDebug` and `pro.joaosousa.queuedisplay.tv`. Install a build without `-PcrashlyticsCollection` afterwards.

## Run on an Android TV emulator

1. Install a TV system image and create an AVD. In Android Studio: **Device Manager → Create Virtual Device → TV → 1080p**, with an API 34 or 35 Google TV image. Or from the command line:

   ```bash
   sdkmanager "system-images;android-34;google-tv;x86_64"
   ```

   ```bash
   avdmanager create avd -n tv_1080p -k "system-images;android-34;google-tv;x86_64" -d tv_1080p
   ```

   On Apple Silicon use the `arm64-v8a` image instead of `x86_64`.

2. Start it, then install and launch the app:

   ```bash
   emulator -avd tv_1080p &
   ```

   ```bash
   ./gradlew installDebug
   ```

   ```bash
   adb shell am start -n pro.joaosousa.queuedisplay.tv/.DisplayActivity
   ```

The app also appears in the TV launcher's app row with its banner.

### Emulator setup: keyboard and D-pad

TV AVDs are created with keyboard input off (`hw.keyboard=no`). The emulator then drops every key from the host keyboard, so the arrow keys do nothing on any screen. On the operator app, left and right don't change the queue number (#38). `adb shell input keyevent` still works, because it injects keys inside the guest.

1. With the emulator stopped, set these lines in `~/.android/avd/<name>.avd/config.ini` (Android Studio calls the first one **Enable keyboard input**, in the AVD's advanced or additional settings):

   ```ini
   hw.keyboard=yes
   hw.dPad=yes
   ```

2. Cold-boot so the new hardware config applies, rather than restoring a snapshot taken with the old one:

   ```bash
   emulator -avd <name> -no-snapshot-load
   ```

The host arrow keys then reach the guest as `KEYCODE_DPAD_LEFT/RIGHT/UP/DOWN` (the default key layout maps them; nothing to configure), and Enter selects. On the operator's home screen, left is −1 and right is +1 on the selected queue.

Another option is the emulator's on-screen D-pad: **Extended controls (⋯) → Directional pad**.

## Install on a box with `adb`

1. On the box, enable developer options (**Settings → System → About → Android TV OS build**, press OK seven times).
   Then turn on **USB debugging** and, for network installs, **Network debugging** / **Wireless debugging**.
2. Connect over the network. The box shows its IP in the debugging settings:

   ```bash
   adb connect 192.168.1.50:5555
   ```

   Accept the prompt on the TV the first time. On Android 11+ with wireless debugging, pair first with `adb pair <ip>:<pairing-port>` and the code shown on the TV.
3. Install (or update, keeping data) and launch:

   ```bash
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```

   ```bash
   adb shell am start -n pro.joaosousa.queuedisplay.tv/.DisplayActivity
   ```

CI uploads the same debug APK as the `android-tv-debug-apk` artifact on every run, so you can install a build without compiling locally.

Launch on boot, keeping the box awake and other kiosk setup come in M8 (`docs/android-tv/DEPLOY.md`).

Release builds **update themselves** (`:update`, started by `DisplayUpdates`; runbook: [The TV display updates itself too](../docs/operator/DEPLOY.md#the-tv-display-updates-itself-too)).
While the display is on screen it asks GitHub for the newest published release at start and every six hours, reads its `queue-display-tv-update.json`, and installs a newer build in the background; the display carries on until Android swaps the app, which then reopens itself.
A display is unattended, so it only updates where Android installs silently (Android 12+ with the two `appops` grants) and never shows the confirmation dialog.
Debug builds have no updater unless a test feed is given ([Try the self-updater on an emulator](#try-the-self-updater-on-an-emulator)).

## Operator app

`:operator` is the native rewrite of the Flutter operator app (design [`2026-11-21-native-operator-app.md`](../docs/design/2026-11-21-native-operator-app.md), Option B).
It **replaces** the Flutter app on a box: same `applicationId` (`pro.joaosousa.queue_management_system`), same Firebase registration (`operator/google-services.json` is a copy of `android/app/google-services.json`), `versionCode` 1000+.
Because the Flutter builds were signed with throwaway debug keys, the first install over the Flutter app needs an uninstall (`adb uninstall pro.joaosousa.queue_management_system`).
Signed releases are published by [`operator-release.yml`](../.github/workflows/operator-release.yml), on every merge to `main` that changes `android-tv/` and on `operator-v*` tags, together with the TV display app's APK; the release key, the per-box cutover and the rollback are in [`docs/operator/DEPLOY.md`](../docs/operator/DEPLOY.md).

A box joins an account by pairing (below); signing in with the account's shared operator email and password is kept for boxes that cannot pair ([`docs/operator-accounts.md`](../docs/operator-accounts.md)).
Operators sign in with an email/password account whose ID token has `email_verified: true` and the claims `{role, org, sites}` (`firestore.rules`).
The login screen also offers **pairing**: a QR code and code beside the form, as on the display app. A box a phone pairs reads its org and site from its `devices/{uid}` doc (the server marks it `operatorBox`), shows setup and home as for an operator of that site, names the account it was added to for 60 seconds, and has no sign-out: removing the TV in the portal returns it to the login screen.
The box's anonymous identity lives in a `FirebaseApp` of its own (`box`, with its own Auth and Firestore), so an email sign-in or sign-out never replaces it and its `devices/{uid}` doc and code stay its own. A box paired by an earlier release, whose identity was in the login's Auth, moves it over on its first start.
An account without a usable role, org or sites, or with an unverified email, sees **No operator access** and is signed out.
After sign-in, **setup** lists the queues of the account's scope (`orgId ==` the claim org, `siteId in` the claimed sites, as Flutter's `queuesQuery`) in a row of tiles: D-pad left/right moves the green highlight, select picks.
**Home** is Flutter's layout at flex 1:3: the live queue column (each tile with its Font Awesome icon), and a black display area with the `HH:mm` clock top right and the RTP news ticker along the bottom (`https://www.rtp.pt/noticias/rss`, refreshed every 15 minutes, last good list kept, hidden until a fetch succeeds). The video slot (`HomeVideoSlot`) is empty until O5. D-pad right is +1 and left is −1 on the selected queue, wrapping 99 → 0 and 0 → 99, from the last known value; each press plays the chime at the queue's `soundVolume`.
A press is a plain `update({number})`, so it works offline: the number changes on screen at once and syncs on reconnect (last writer wins).
Back returns to setup. The selected queue is remembered across restarts (DataStore) and forgotten on sign-out.
A denied read shows **Access denied**, never "No queues"; a write the server rejects shows a short message on home.

Release builds **update themselves** (`:update`, runbook: [Remote updates](../docs/operator/DEPLOY.md#6-remote-updates)).
When the app is opened, `AppUpdater` asks GitHub for the newest published `operator-v*` release, reads its `queue-operator-update.json`, and if the `versionCode` is higher downloads the APK, checks its SHA-256 and installs it through `PackageInstaller`; the update screen replaces the app meanwhile.
Android only accepts an APK signed with the installed app's key. The install is silent on Android 12+ and one confirmation on older boxes.
Debug builds have no updater unless a test feed is given ([Try the self-updater on an emulator](#try-the-self-updater-on-an-emulator)).

### Run against the Auth emulator

Debug builds talk to the Auth emulator (project `demo-qms`) when built with `-PfirebaseEmulatorHost=<host>`; release builds ignore it.

1. Start the Auth and Firestore emulators from the repo root, then seed the contract fixtures (from `admin-portal/`; see [Run against the Firestore emulator](#run-against-the-firestore-emulator)):

   ```bash
   firebase emulators:start --only auth,firestore --project demo-qms
   ```

   ```bash
   pnpm install && pnpm seed
   ```

2. To sign in rather than pair (a box that cannot pair), create a verified operator account with `grant-operator` ([`docs/operator-accounts.md`](../docs/operator-accounts.md)). It prints a generated password once:

   ```bash
   pnpm grant-operator --email lisboa@clinica.example --org org_clinica_K9xP --site site_lisboa_Wd2e
   ```

   An org with no admin yet (set up by hand before the portal) gets one with `pnpm grant-org-admin --email <existing account> --org <orgId> --site <siteId>`, so the portal can pair boxes into it.

   To see the no-access screen, also create an account without claims through the emulator's REST API:

   ```bash
   curl -s -H "Content-Type: application/json" "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key" -d '{"email":"nobody@clinica.example","password":"operator-test-123"}'
   ```

   An account without claims sees **No operator access** whether or not its email is verified. To get the role message rather than the unverified one, verify it with the `localId` the call returned:

   ```bash
   curl -s -H "Authorization: Bearer owner" -H "Content-Type: application/json" "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-qms/accounts:update" -d '{"localId":"<localId>","emailVerified":true}'
   ```

3. Build, install and launch. From an Android emulator the dev machine is `10.0.2.2`:

   ```bash
   ./gradlew :operator:installDebug -PfirebaseEmulatorHost=10.0.2.2
   ```

   ```bash
   adb shell am start -n pro.joaosousa.queue_management_system/pro.joaosousa.queuedisplay.operator.OperatorActivity
   ```

4. With the remote (or `adb shell input keyevent`): type the email, press Enter (focus moves to the password), type the password, press Enter.
   The operator account reaches setup with its site's queues; the role-less one sees **No operator access**.
   Pick a queue with select, then press right/left (`adb shell input keyevent KEYCODE_DPAD_RIGHT`): the number changes in the Firestore emulator UI and on every other client.

CI uploads the operator's debug APK as the `operator-debug-apk` artifact.

### Try the self-updater on an emulator

A debug build has no updater unless it is given a release feed with `-PoperatorUpdateFeedUrl=<url>` (plain `http://` is allowed in debug builds only).
Two debug builds are signed with the same local debug key, so one can update to the other.

1. Build an "installed" and a "new" version, both pointing at a feed on the dev machine (`10.0.2.2` from an emulator), and keep a copy of each:

   ```bash
   ./gradlew :operator:assembleDebug -PoperatorVersionCode=1001 -PoperatorVersionName=2.0.1 -PoperatorUpdateFeedUrl=http://10.0.2.2:8765/releases.json && cp operator/build/outputs/apk/debug/operator-debug.apk /tmp/v1.apk
   ```

   ```bash
   mkdir -p /tmp/feed && ./gradlew :operator:assembleDebug -PoperatorVersionCode=1002 -PoperatorVersionName=2.0.2 -PoperatorUpdateFeedUrl=http://10.0.2.2:8765/releases.json && cp operator/build/outputs/apk/debug/operator-debug.apk /tmp/feed/queue-operator-2.0.2.apk
   ```

2. Write the two files the app reads, in `/tmp/feed`: `queue-operator-update.json` (the manifest the release workflow attaches, see `UpdateManifest`) and `releases.json` (GitHub's "list releases" answer, cut down to what `ReleaseFeed` reads):

   ```bash
   cd /tmp/feed && jq -n --arg sha256 "$(shasum -a 256 queue-operator-2.0.2.apk | cut -d' ' -f1)" --argjson size "$(wc -c < queue-operator-2.0.2.apk)" '{versionCode: 1002, versionName: "2.0.2", minSdk: 26, apk: "queue-operator-2.0.2.apk", sha256: $sha256, size: $size}' > queue-operator-update.json
   ```

   ```bash
   cd /tmp/feed && jq -n '[{tag_name: "operator-v2.0.2", draft: false, prerelease: false, published_at: "2026-12-20T10:00:00Z", assets: [{name: "queue-operator-2.0.2.apk", browser_download_url: "http://10.0.2.2:8765/queue-operator-2.0.2.apk"}, {name: "queue-operator-update.json", browser_download_url: "http://10.0.2.2:8765/queue-operator-update.json"}]}]' > releases.json
   ```

3. Serve the folder (leave it running), then install the old version with the cutover grants ([`DEPLOY.md`](../docs/operator/DEPLOY.md), step 6) and open it:

   ```bash
   cd /tmp/feed && python3 -m http.server 8765 --bind 127.0.0.1
   ```

   ```bash
   adb install /tmp/v1.apk && adb shell appops set pro.joaosousa.queue_management_system REQUEST_INSTALL_PACKAGES allow && adb shell appops set pro.joaosousa.queue_management_system SYSTEM_ALERT_WINDOW allow
   ```

   ```bash
   adb shell am start -n pro.joaosousa.queue_management_system/pro.joaosousa.queuedisplay.operator.OperatorActivity
   ```

   The update screen shows, and on an API 31+ emulator the app comes back as 2.0.2 without a prompt (`adb shell dumpsys package pro.joaosousa.queue_management_system | grep versionName`).
   `adb logcat -s QueueOperator` prints the outcome of each check. To run it again, put the old version back with `adb install -r -d /tmp/v1.apk`.

The TV display app is tried the same way, with its own names: build `:app:assembleDebug` with `-PtvVersionCode`, `-PtvVersionName` and `-PtvUpdateFeedUrl` (the APK is `app/build/outputs/apk/debug/app-debug.apk`), call the feed's files `queue-display-tv-2.0.2.apk` and `queue-display-tv-update.json`, give the grants to `pro.joaosousa.queuedisplay.tv`, start `pro.joaosousa.queuedisplay.tv/.DisplayActivity` and read `adb logcat -s QueueDisplay`.
Add `-PfirebaseEmulatorHost=10.0.2.2` to both builds, or the debug app registers the emulator as a device in the real project.
There is no update screen: the display stays up and comes back as 2.0.2. Without the grants, or on an API 30 emulator, it logs `InstallFailed` and downloads nothing.

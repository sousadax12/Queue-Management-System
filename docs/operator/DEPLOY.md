# Deploying the operator app

How to sign and release the native operator app (`android-tv/`, module `:operator`) and how to
move a box from the Flutter app to it. Background: the "Distribution and upgrade" section of the
[native operator design](../design/2026-11-21-native-operator-app.md).

The short version:

- The native app **replaces** the Flutter app: same `applicationId`
  (`pro.joaosousa.queue_management_system`), same Firebase registration.
- Android only installs an update over an app signed with **the same key**. The Flutter APKs on
  the boxes were signed with debug or CI-runner keys we don't hold, so each box needs a
  **one-time uninstall** of Flutter. After that, every release is signed with one release key and
  installs in place with `adb install -r`.
- Releases are sideloaded APKs from GitHub Releases, built by
  [`operator-release.yml`](../../.github/workflows/operator-release.yml): by itself on every
  merge to `main` that changes the app, or when you push an `operator-v*` tag.
- Each release also carries the **TV display app** (`:app`, `pro.joaosousa.queuedisplay.tv`),
  with the same version and signed with the same key. It is a separate app that installs
  beside the operator app; see [the TV display APK](#the-tv-display-apk).
- After that first install, a box **updates itself** from GitHub Releases the next time the app is
  opened: no `adb`, no visit, and it doesn't matter which network the box is on. The TV display
  app does the same while it runs. See [Remote updates](#6-remote-updates).

## 1. One-time: create the release key

> [!TIP]
> Quick path: [`scripts/operator-release-wizard.sh`](../../scripts/operator-release-wizard.sh)
> walks you through this section and the next one (keystore, secrets, backup, tag), checking each
> step and asking before every change. Try `--dry-run` first to see what it would do. The manual
> steps below do the same thing by hand.

Do this once, on your own machine. Nobody else (and no agent) should ever see the keystore or
its password.

1. Create the keystore. Use a long random password. PKCS12 keystores use the store password for
   the key too, so you only choose one password:

   ```bash
   keytool -genkeypair -v -keystore queue-operator-release.jks -storetype PKCS12 -alias queue-operator -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Queue Management System operator"
   ```

2. Note the certificate's SHA-256 fingerprint. Every release's notes repeat it, so you can check
   that a release was signed with your key:

   ```bash
   keytool -list -v -keystore queue-operator-release.jks -alias queue-operator | grep SHA256
   ```

3. Add the four repository secrets. `gh secret set` without a value prompts for it, so the
   password never lands in your shell history. Paste the same password for both password secrets:

   ```bash
   base64 -i queue-operator-release.jks | gh secret set OPERATOR_KEYSTORE_BASE64 -R sousadax12/Queue-Management-System
   ```

   ```bash
   gh secret set OPERATOR_KEYSTORE_PASSWORD -R sousadax12/Queue-Management-System
   ```

   ```bash
   gh secret set OPERATOR_KEY_PASSWORD -R sousadax12/Queue-Management-System
   ```

   ```bash
   echo -n queue-operator | gh secret set OPERATOR_KEY_ALIAS -R sousadax12/Queue-Management-System
   ```

   Check that all four are listed:

   ```bash
   gh secret list -R sousadax12/Queue-Management-System
   ```

4. **Back up the keystore and its password**, together, somewhere that survives losing this
   laptop (a password manager entry with the `.jks` attached, plus an offline copy). Then delete
   any loose copies.

> [!WARNING]
> If the keystore or its password is lost, no future release can update the installed apps
> (the operator app and the TV display app are signed with this one key).
> Every box would need another uninstall and reinstall, by hand, like the first cutover. GitHub
> secrets can't be read back, so the secret is not a backup.

The same variables also work for a local signed build (handy to test a box before a release):

```bash
cd android-tv
OPERATOR_KEYSTORE_BASE64="$(base64 -i ~/path/queue-operator-release.jks)" OPERATOR_KEYSTORE_PASSWORD=... OPERATOR_KEY_ALIAS=queue-operator OPERATOR_KEY_PASSWORD=... ./gradlew :operator:assembleRelease -PoperatorVersionCode=1000
```

Without them, `./gradlew :operator:assembleRelease` builds `operator-release-unsigned.apk`. It
never signs with the debug key. Setting only some of the four fails the build and names the
missing ones. The TV display app works the same way with `:app:assembleRelease` and
`-PtvVersionCode=...`: it reads the same four variables.

## 2. Cut a release

> [!TIP]
> Quick path: the last stage of
> [`scripts/operator-release-wizard.sh`](../../scripts/operator-release-wizard.sh) tags
> `origin/main`, pushes the tag and links the workflow run: the quickest way to the first
> release. It is safe to re-run later: it skips the keystore and secrets once they are set.

There are two ways to publish a release, both below. In each, the **Operator release** workflow
builds both APKs, checks them with `apksigner verify`, and creates the GitHub Release
`operator-v<version>` with ten files:

| File                             | What it is                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------- |
| `queue-operator-<version>.apk`   | The operator app (`:operator`), the one in this doc.                         |
| `queue-display-tv-<version>.apk` | The TV display app (`:app`).                                                 |
| `<each APK>.sha256`              | The SHA-256 of that APK, for `shasum -a 256 -c`.                             |
| `queue-operator.apk`             | A byte-identical copy of the versioned operator APK, with a fixed name.      |
| `queue-display-tv.apk`           | The same for the TV display APK.                                             |
| `queue-operator.apk.sha256`, `queue-display-tv.apk.sha256` | The SHA-256 of each copy.                  |
| `queue-operator-update.json`     | What the operator boxes read to [update themselves](#6-remote-updates).      |
| `queue-display-tv-update.json`   | The same for the [TV displays](#the-tv-display-updates-itself-too).          |

The two fixed-name copies exist for links that must not change:
`https://github.com/sousadax12/Queue-Management-System/releases/latest/download/queue-display-tv.apk`
(and `queue-operator.apk`) always answer the newest release that is not a pre-release. The update
manifests, the self-updaters and `scripts/adb-install-latest.sh` keep naming the versioned files.

The release notes show the signing certificate's SHA-256, which must match the one you noted in
step 1, and list the pull requests merged since the previous release. The workflow fails if the
two APKs are not signed with the same certificate.

> [!IMPORTANT]
> Publishing a release **rolls it out**: every box that runs a self-updating build installs it,
> an operator box the next time the app is opened and a TV display within six hours. That
> includes the automatic release of a merge to `main`. A pre-release (a tag with a suffix, such as `operator-v2.1.0-rc.1`) is never installed
> automatically, so use one to try a build on the pilot box **before** merging. See
> [Remote updates](#6-remote-updates).

### Automatic: merge to `main`

Once the four secrets are set, every merge to `main` that changes either app is released with
no further step: the workflow builds that commit, picks the next version, creates the
`operator-v<version>` tag on it and publishes the Release.

- **What counts as a change to an app:** anything under `android-tv/` except Markdown files.
  Other merges (admin portal, docs, Flutter, workflows) publish nothing. A change to one app
  releases both, so the two always share a version.
- **The next version** is the latest `operator-v<major>.<minor>.<patch>` tag, bumped from the
  [Conventional Commits](https://www.conventionalcommits.org) that touched `android-tv/` since
  that tag. For a squash merge, the commit's first line is the pull request title:

  | Commits since the last release                             | Bump  | Example       |
  | ---------------------------------------------------------- | ----- | ------------- |
  | A breaking change (`feat!:`, or a `BREAKING CHANGE:` line) | major | 2.3.1 → 3.0.0 |
  | A first line starting with `feat:` or `feat(scope):`       | minor | 2.3.1 → 2.4.0 |
  | Anything else                                              | patch | 2.3.1 → 2.3.2 |

  With no release yet, the first one is `2.0.0` (Flutter was 1.x). Pre-release tags are skipped
  when looking for the latest version.
- **Without the secrets** the run passes with a `No release published` warning and ships
  nothing, like the other deploys from `main`.
- Merges are released one at a time. If several wait, only the newest is built: it contains
  the others.

### By hand: push a tag

Use a tag to choose the version yourself (to jump to a version the commits don't ask for, or to
publish a pre-release). Automatic releases carry on from the highest tag.

1. Make sure `main` is green and has what you want to ship.
2. Tag the commit and push the tag. The tag is `operator-v<major>.<minor>.<patch>`. A suffix
   makes a pre-release, e.g. `operator-v2.1.0-rc.1`:

   ```bash
   git tag operator-v2.1.0 origin/main
   ```

   ```bash
   git push origin operator-v2.1.0
   ```

If a secret is missing, a tag's run fails in its first job with
`Missing signing secrets: Add these repository secrets: ...` and lists them.

You can also run the workflow by hand (**Actions → Operator release → Run workflow**). That
builds and verifies a signed APK and keeps it as a workflow artifact, but publishes nothing.

### Versions

- `versionName` is the tag without `operator-v`, for both apps. The tag keeps the `operator-v`
  prefix although the release holds the TV display app too: the next version is worked out
  from the existing tags.
- `versionCode` is `1000 + github.run_number` of this workflow, for both apps, so each release
  is higher than the last and higher than any Flutter build (those were all 1). Re-running a failed run keeps
  its number, and a re-run of a merge that is already released rebuilds the same version. Don't
  rename the workflow file or move a trigger to another workflow: GitHub would restart
  `run_number` at 1, and the next release would be a "downgrade" that `adb install -r` refuses.

### The TV display APK

`queue-display-tv-<version>.apk` is the native TV display app (`pro.joaosousa.queuedisplay.tv`,
[`android-tv/README.md`](../../android-tv/README.md)). It is still being built towards its own
pilot (milestone M9 of [its design](../design/2026-11-15-android-tv-display.md)), so treat it as
a preview until then; the rest of this runbook is about the operator app.

- It installs **beside** the operator app and the Flutter app: a different `applicationId`.
- Install it the same way: check the download, then `adb install -r`.

  ```bash
  shasum -a 256 -c queue-display-tv-2.0.1.apk.sha256
  ```

  ```bash
  adb install -r queue-display-tv-2.0.1.apk
  ```

- A box or emulator that has a **debug** build of it (from Android Studio, `installDebug` or
  CI's `android-tv-debug-apk`) needs `adb uninstall pro.joaosousa.queuedisplay.tv` first: a debug
  build is signed with another key. That gives the box a new device id, so it has to be claimed
  again.
- Its `versionCode` is what the portal compares with a template's `minVersionCode`
  (`android-tv/contract/templates.json`). Release builds are 1000 or more; debug builds are 1.
- It updates itself like the operator app, with its own grants (the package name differs):
  see [The TV display updates itself too](#the-tv-display-updates-itself-too).

## 3. Cut a box over from Flutter

### Before the first box: run the audit

The native app reads a few queue fields the Flutter app ignored or handled differently. Run the
audit against production **before cutting any box over**, and again after you fix what it finds.
It is read-only: it reads the `queues` collection once and never writes.

One-time setup (Node 24): `cd admin-portal && corepack enable && pnpm install`. Sign in with your
own Google account (`gcloud auth application-default login`) or point
`GOOGLE_APPLICATION_CREDENTIALS` at a service account key file; a read-only role such as
`roles/datastore.viewer` is enough. Then, from the repo root:

```bash
scripts/pre-cutover-audit.sh --project <firebase-project-id>
```

Add `--json` for machine-readable output; `--help` lists everything. The exit code is 0 when
nothing needs attention, 1 when a queue does, and 2 when the audit itself failed (bad
credentials, wrong project id).

How to read the result. The table has one row per queue; `ATTENTION` rows are explained below it
with a `[!]` line each. `[i]` lines are for information and need no action.

| Column             | What it shows                                                                                       | What to do when flagged                                                                                                                                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TEXT COLOUR`      | The tile's text colour on the native app. `(default)` means the field is missing.                   | Flutter always painted white text; the native app paints `foregroundColor`. If it is **not white**, the tile will look different: set it to white in the portal, or accept the new look. Missing is fine (white).                                                                                                    |
| `CONTRAST`         | Contrast of the text against `backgroundColor`. Below 3:1 is hard to read.                          | Flagged only when a non-white `foregroundColor` causes it. With white text it is a note: the tile already looks like that on Flutter.                                                                                                                                                                                |
| `VIDEO`            | The kind of `videoURL`: `empty`, `youtube`, `youtube-playlist`, `mp4`, `hls-dash`, `http`, `other`. | `http`: the video stays black on the native app, switch it to `https://` or YouTube. `hls-dash` and `other`: test that queue's video on the pilot box. `youtube-playlist` is an `[i]` note: it plays the whole playlist, which Flutter never did. `malformed` or `youtube-no-id`: the URL is wrong, fix or clear it. |
| `ORG/SITE`         | Whether the queue has `orgId` and `siteId`.                                                         | Without them the native app can't see the queue. Run the backfill first (`pnpm backfill:queues`, [admin-portal README](../../admin-portal/README.md)).                                                                                                                                                               |
| `DEFAULTED FIELDS` | Fields that are missing or invalid, which the native app replaces with its defaults.                | The `[!]` line lists each default. Flutter can't read such a queue at all; the native app shows it with the defaults and no error. Set the fields in the portal.                                                                                                                                                     |

Cut over only boxes whose queues are `ok`, or whose flagged differences you have decided to
accept.

### Cut over one box

You need: a computer with `adb` and the Android SDK build tools (for `apksigner`), the box on the
same network with network debugging on (or a USB cable), the release APK, the portal admin sign-in
of the box's account (the box pairs in step 8; a box that cannot pair needs the site's shared
operator account instead), and the box's current Flutter APK as a rollback (step 4 below).

Run these one at a time. `$BUILD_TOOLS` is your newest `$ANDROID_HOME/build-tools/<version>`.

1. **Connect.** On the box enable developer options and network (or USB) debugging, then:

   ```bash
   adb connect <box-ip>:5555
   ```

   ```bash
   adb devices
   ```

2. **Check the Android version.** The app needs Android 8.0 (API 26) or newer. This must print
   26 or more; if it doesn't, stop: the box can't run the native app.

   ```bash
   adb shell getprop ro.build.version.sdk
   ```

3. **Check what is installed and who signed it.**

   ```bash
   adb shell dumpsys package pro.joaosousa.queue_management_system | grep -E "versionCode|versionName"
   ```

   ```bash
   adb pull "$(adb shell pm path pro.joaosousa.queue_management_system | head -1 | sed 's/^package://' | tr -d '\r')" flutter-<box-name>.apk
   ```

   ```bash
   "$BUILD_TOOLS/apksigner" verify --print-certs flutter-<box-name>.apk
   ```

   - `versionCode` 1 (or below 1000) and a certificate that isn't yours: it's the Flutter app.
     Go on. **Keep `flutter-<box-name>.apk`**: it is this box's rollback.
   - `versionCode` 1000 or more and your release certificate: the box already runs the native
     app. Skip the uninstall and just `adb install -r` the new APK (step 5), then do the
     grants in step 6 if the box never had them.

4. **Uninstall Flutter.** This also removes its local data (only the old sign-in session).

   ```bash
   adb uninstall pro.joaosousa.queue_management_system
   ```

5. **Install the native app.** Check the download first, then install:

   ```bash
   shasum -a 256 -c queue-operator-2.0.0.apk.sha256
   ```

   ```bash
   adb install -r queue-operator-2.0.0.apk
   ```

   If it fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE ... signatures do not match`, an app
   signed with another key is still installed: go back to step 4.

6. **Let the app update itself.** Two one-time grants, so later releases need no visit
   ([Remote updates](#6-remote-updates)). The first allows the app to install its own updates;
   the second lets it reopen itself afterwards, and start by itself when the box boots, on
   Android 10 and newer:

   ```bash
   adb shell appops set pro.joaosousa.queue_management_system REQUEST_INSTALL_PACKAGES allow
   ```

   ```bash
   adb shell appops set pro.joaosousa.queue_management_system SYSTEM_ALERT_WINDOW allow
   ```

   Then make Android save them now. It otherwise writes them to disk up to half an hour later,
   and a box that loses power before that (step 11 restarts it) comes back without them:

   ```bash
   adb shell appops write-settings
   ```

   Check that both say `allow`:

   ```bash
   adb shell appops get pro.joaosousa.queue_management_system | grep -E "REQUEST_INSTALL_PACKAGES|SYSTEM_ALERT_WINDOW"
   ```

   Android forgets both when the app is uninstalled, so run them again after any uninstall.

7. **Launch it** from the box's launcher (or with adb):

   ```bash
   adb shell am start -n pro.joaosousa.queue_management_system/pro.joaosousa.queuedisplay.operator.OperatorActivity
   ```

8. **Pair the box from the portal.** The login screen shows a QR code and a code beside the
   form. In the portal, sign in as the account's admin, open **Add a TV** and scan or type the
   code. The box then shows the queues of the establishment it was paired into (the
   account's first one unless you pick another) and names the account for
   a minute. This is how a box joins an account; it needs no password on the box. An account
   the portal does not manage yet (a hand-made org with no admin) first needs one:
   `pnpm grant-org-admin` ([operator accounts](../operator-accounts.md#make-an-existing-account-an-org-admin)).
   Only a box that cannot pair (no camera or keyboard at hand to use the portal, or an account
   the portal cannot reach) signs in instead, with the site's shared operator account created
   with `pnpm grant-operator`: type the email with the remote, Enter, the password, Enter.
   **No operator access** means the account has no claims or an unverified email: re-run
   `grant-operator` for it.
9. **Pick the queue** this box drives: left/right moves the highlight, select picks it.
10. **Check that it works.** Press right on the remote: the number goes up by one and the chime
    plays. Check that the new number shows on a display of that queue (another box, the TV
    display app, or the queue's document in the Firestore console). Press left to put it back.
11. Restart the box (power off and on) and check that the app opens by itself, still signed in,
    on the same queue. On Android 10 and newer that needs the second grant of step 6; and the
    app must have been opened once since it was installed (step 7), because Android sends no
    boot broadcast to an app that has never run. If the box stays on its launcher, open the app
    from there and check the grant.
12. Disconnect: `adb disconnect`, and turn network debugging off again if the box shouldn't
    keep it.

Write down for each box: its name, Android version, the date, the version installed, and where
its `flutter-<box-name>.apk` is kept.

## 4. Roll back to Flutter

The native app and the Flutter APK are signed with different keys, so a rollback is again an
uninstall plus an install:

```bash
adb uninstall pro.joaosousa.queue_management_system
```

```bash
adb install flutter-<box-name>.apk
```

Then sign in to the Flutter app as before. Where to get the Flutter APK, best first:

1. The `flutter-<box-name>.apk` you pulled from that box in step 3 of the cutover: exactly what
   the box ran.
2. The latest `app-debug-apk` artifact from `main`. The **CI** workflow
   ([`ci.yml`](../../.github/workflows/ci.yml)) builds it, through
   [`build-apk.yml`](../../.github/workflows/build-apk.yml), on pushes that touch the Flutter
   app, so not every CI run has one. Artifacts expire after 30 days, so download one before the
   pilot and keep it with the box APKs. This finds the newest unexpired one from `main`:

   ```bash
   gh run download -R sousadax12/Queue-Management-System "$(gh api 'repos/sousadax12/Queue-Management-System/actions/artifacts?name=app-debug-apk&per_page=50' --jq '[.artifacts[] | select(.workflow_run.head_branch == "main" and (.expired | not))][0].workflow_run.id')" --name app-debug-apk
   ```

3. Build it from the repo root: `flutter build apk --debug --no-tree-shake-icons`
   (APK in `build/app/outputs/flutter-apk/app-debug.apk`).

Note that the current Flutter `main` build uses the claims too, so it works under the same
accounts and rules as the native app.

## 5. Pilot sign-off

Run the native app on **one** box for **one full working day** before cutting over the others.
The owner signs off when every item holds:

- [ ] Before the day: the box was cut over with the checklist above, and its
      `flutter-<box-name>.apk` and a Flutter `app-debug-apk` are saved for rollback.
- [ ] At opening time, opening the app from the launcher (as with Flutter) lands on home, still
      signed in, on the right queue.
- [ ] Every press of the remote moved the number by exactly one, at once, with the chime, all day.
- [ ] Each change showed on the displays for that queue within a few seconds.
- [ ] Wrap-around works (99 → 0 with right, 0 → 99 with left).
- [ ] The clock is right and the news ticker scrolls.
- [ ] The queue's video plays and loops (if the queue has one). Supported: a direct file such as
      MP4, an HLS stream (`.m3u8`), a DASH stream (`.mpd`), and a YouTube video or playlist
      (muted). A stream is recognised by the end of its URL path, so a playlist URL without
      `.m3u8` or `.mpd` there stays black. An `http://` video URL stays black in this build;
      switch such queues to `https://` or YouTube before the pilot.
- [ ] A YouTube playlist (a link with `list=`, such as `youtube.com/playlist?list=…` or
      `youtube.com/watch?v=…&list=…`) plays every video in order and starts again after the
      last one; a link that also names a video starts there. The playlist must be public or
      unlisted. A video in it that cannot be embedded is skipped. A mix (`list=RD…`) plays only
      the link's own video. Builds up to `operator-v2.2.1` have no playlist support: there a
      playlist link stays black, or loops only the link's own video. Between two videos YouTube
      shows its loading spinner: 5 to 15 s on a Mi TV Stick (1 GB) with `operator-v2.3.0`, so a
      playlist of one-minute videos is loading much of the time there. Prefer longer videos, or
      one looping video, on such a stick.
- [ ] A network drop (unplug or turn Wi-Fi off for a minute, press a few times, reconnect):
      the box keeps counting and the displays catch up after the reconnect.
- [ ] After a power cut or restart in the day, the app opens signed in on the same queue.
- [ ] No crash or "Access denied" all day. If one happened, note the time and pull the log with
      `adb logcat -d > pilot-<box-name>.log`. A crash of a release build is also reported to
      Firebase Crashlytics (console, **Crashlytics**, app `pro.joaosousa.queue_management_system`).
- [ ] Operators found nothing missing compared with the Flutter app.

After sign-off, cut over the other boxes with the same checklist. Retiring the Flutter app
(`lib/`, `ios/`, `web/`, `test/`, `build-apk.yml`) is a separate PR after that.

## 6. Remote updates

From the first release that includes the self-updater, a box updates itself. You publish a
release ([Cut a release](#2-cut-a-release)); nothing else is needed, and the box can be on any
network with internet access.

> [!NOTE]
> `operator-v2.0.0` and `operator-v2.0.1` have no self-updater. A box running one of them needs
> the first self-updating release installed by hand once (`adb install -r`, cutover step 5) and
> the grants of step 6. The TV display app has its updater from the release after
> `operator-v2.1.0`.

### How it works

1. Each time the app is opened (and when it comes back to the front after 6 hours or more), it
   asks GitHub for this repository's releases and picks the most recently published one whose tag
   starts with `operator-v` and that is neither a draft nor a pre-release.
2. It reads that release's `queue-operator-update.json`. If its `versionCode` is higher than the
   running build's (and the box's Android is new enough), the app shows **Updating to version
   …** and downloads the APK.
3. It checks the download against the SHA-256 in the manifest, then hands it to Android. Android
   only accepts an APK signed with the release key, so nobody without the keystore can push a
   build to the boxes.
4. Android replaces the app. Sign-in and the selected queue are kept.

What the operator sees depends on the box:

| Box                                         | What happens                                                                                                                                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android 12 or newer, with the step 6 grants | The update installs with no prompt and the app reopens by itself, a few seconds after the download.                                                                                                       |
| Android 8 to 11, with the step 6 grants     | Android asks whether to install the update. The highlight may start on **Cancel**: move to **Install** (or **Update**) with the remote and press select. The app then reopens by itself.                   |
| Any box without the grants                  | Android first asks to allow installs from this app (a settings screen), then asks whether to install the update. Afterwards the operator may have to open the app again from the launcher.                |

Both rows with the grants were checked on emulators (Android 14 TV and Android 11); try the pilot
box's own Android version before relying on it for a whole site.

The update never gets in the operator's way: without a network, or if the check, the download or
the install fails or is cancelled, the app carries on with the build it has and tries again at
the next launch. Two things to know:

- The update only runs while the app is on screen. If something else covers it (the box's
  launcher, a system dialog), it carries on when the app is back in front.
- Android doesn't install silently in the first half-minute after a box starts. An app opened
  straight after power-on shows **Installing** until then.

### The TV display updates itself too

The TV display app (`pro.joaosousa.queuedisplay.tv`) uses the same updater and the same
releases, with its own file (`queue-display-tv-update.json`). Nobody sits in front of a display
with a remote, so it differs in three ways:

- **It checks while it runs:** when the display starts, then every six hours (fifteen minutes
  after a check that failed on the network). It doesn't need to be reopened.
- **It shows nothing.** The display carries on while the new build is downloaded and checked.
  When Android swaps the app, the screen shows the box's launcher for a few seconds, then the
  display reopens by itself.
- **It never shows Android's confirmation dialog**, which would sit on top of the display until
  someone found the remote. It updates only where Android installs silently: **Android 12 or
  newer, with the two grants below**. Any other box downloads nothing, stays on its build, and
  logs why; update it with `adb install -r`.

Give each display box the grants once, after its first install of a self-updating release:

```bash
adb shell appops set pro.joaosousa.queuedisplay.tv REQUEST_INSTALL_PACKAGES allow
```

```bash
adb shell appops set pro.joaosousa.queuedisplay.tv SYSTEM_ALERT_WINDOW allow
```

```bash
adb shell appops write-settings
```

The first lets the app install its own updates, the second lets it reopen itself afterwards, and
the third makes Android save both now instead of up to half an hour later.

Checked on emulators: Android 14 TV with the grants updated silently and reopened in about two
seconds; Android 14 TV without them and Android 11 with them downloaded nothing and showed no
dialog.

### Roll out safely

- **Merging is releasing.** A merge to `main` that changes either app publishes a release
  ([Automatic: merge to `main`](#automatic-merge-to-main)), and every box takes it: an operator
  box at its next launch, a display within six hours, whatever it is showing at that moment.
  Treat such a merge as a deploy to every site.
- **Pilot first.** Before merging, tag the pull request's commit as a pre-release
  (`operator-v2.1.0-rc.1`). No box installs a pre-release by itself. Install it on the pilot box
  with `adb install -r`, and merge when it has proved itself: the release of that merge reaches
  every box, the pilot box included (its `versionCode` is higher).
- **Stop a rollout.** Open the release on GitHub, **Edit**, tick **Set as a pre-release** and save
  (or delete the release). Boxes that haven't updated yet stay where they are. Boxes that already
  updated keep the new build: Android can't downgrade an app in place, so fix forward with a new
  release, or [roll a box back](#4-roll-back-to-flutter) by hand.
- **Hurry a box up.** Ask the site to close the app and open it again. For a display, turning
  the box off and on does the same.

### Check a box

With the box connected over adb:

```bash
adb shell dumpsys package pro.joaosousa.queue_management_system | grep -E "versionCode|versionName"
```

```bash
adb logcat -d -s QueueOperator
```

For a TV display, use its package name and log tag:

```bash
adb shell dumpsys package pro.joaosousa.queuedisplay.tv | grep -E "versionCode|versionName"
```

```bash
adb logcat -d -s QueueDisplay
```

Each app logs one `Update check: …` line per check: `UpToDate`, `Installed`, or the reason a
check, download or install failed. On a display, `InstallFailed` with `not allowed to install
updates` means the grants are missing, and `asks for a confirmation on every install` means the
box runs Android 11 or older. A `CheckFailed` with `HTTP 403` is GitHub's rate limit (60
requests an hour per public IP address, shared by all the boxes of a site): it clears by itself.

### Limits

- Updates come from this repository's public releases. If the repository becomes private, the
  boxes can no longer read them and the feed has to move.
- An operator box only updates when the app is opened or returns to the front. One that sits on
  home for days without either stays on its build until then.
- A display only updates while it is on screen, and only on Android 12 or newer with its grants.
- A display installs an update as soon as it finds one, at any time of day: its screen shows the
  launcher for a few seconds. There is no quiet-hours window.
- GitHub must be reachable from the box's network.

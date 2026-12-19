#!/usr/bin/env bash
#
# Downloads the latest released APK from GitHub Releases and installs it on a box over adb.
#
#   scripts/adb-install-latest.sh <box-ip>[:port] [operator|tv|both] [--version <version>] [--no-launch]
#
#   scripts/adb-install-latest.sh 192.168.1.50             # update whichever app the box has
#   scripts/adb-install-latest.sh 192.168.1.50 operator    # the operator app
#   scripts/adb-install-latest.sh 192.168.1.50 tv          # the TV display app
#   scripts/adb-install-latest.sh 192.168.1.50 tv --version 2.3.0-rc.1
#
# - The port defaults to 5555. The box needs network debugging on (android-tv/README.md,
#   "Install on a box with adb").
# - Without an app, it updates the app that is already on the box (both, if it has both).
# - "Latest" is the newest published release that is not a pre-release. Pass --version to
#   install another one, a pre-release included.
# - The download is checked against the release's SHA-256 before it is installed, and the app
#   is installed in place (`adb install -r`), so its data and its grants are kept.
# - If the app on the box is signed with another key (a debug or Flutter build), Android
#   refuses that. The script then uninstalls it, which removes its data (someone has to sign in
#   on the box again), and installs the release.
# - After a first install or such a reinstall it also gives the app the two grants that let it
#   update itself (docs/operator/DEPLOY.md, "Let the app update itself").
#
# Needs adb and curl. QMS_REPO overrides the GitHub repository (owner/name).

set -euo pipefail

REPO="${QMS_REPO:-sousadax12/Queue-Management-System}"
TAG_PREFIX="operator-v"
DEFAULT_PORT=5555

usage() {
  sed -n '3,10p' "$0" | sed 's/^# \{0,1\}//'
}

die() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}

info() {
  printf '==> %s\n' "$1"
}

# Sets LABEL, PACKAGE, ASSET and ACTIVITY for an app.
describe() {
  case "$1" in
    operator)
      LABEL="Operator app"
      PACKAGE="pro.joaosousa.queue_management_system"
      ASSET="queue-operator"
      ACTIVITY="$PACKAGE/pro.joaosousa.queuedisplay.operator.OperatorActivity"
      ;;
    tv)
      LABEL="TV display app"
      PACKAGE="pro.joaosousa.queuedisplay.tv"
      ASSET="queue-display-tv"
      ACTIVITY="$PACKAGE/.DisplayActivity"
      ;;
    *) die "unknown app '$1'" ;;
  esac
}

# adb on the box. stdin is closed so `adb shell` can't swallow the script's own input.
box() {
  "$ADB" -s "$SERIAL" "$@" < /dev/null
}

is_installed() {
  [ -n "$(box shell pm path "$1" 2> /dev/null | tr -d '\r' || true)" ]
}

installed_version() {
  box shell dumpsys package "$1" 2> /dev/null | tr -d '\r' |
    awk -F= '/versionName=/ && !v { v = $2 } END { print v }' || true
}

# ── Arguments ────────────────────────────────────────────────────────────────

target=""
app=""
version=""
launch=true

while [ $# -gt 0 ]; do
  case "$1" in
    -h | --help)
      usage
      exit 0
      ;;
    --version)
      [ $# -ge 2 ] || die "--version needs a value, e.g. --version 2.2.1"
      version="$2"
      shift
      ;;
    --version=*) version="${1#--version=}" ;;
    --no-launch) launch=false ;;
    -*) die "unknown option '$1' (see --help)" ;;
    operator | tv | both)
      [ -z "$app" ] || die "more than one app given: '$app' and '$1'"
      app="$1"
      ;;
    *)
      [ -z "$target" ] || die "unexpected argument '$1' (the box is already '$target')"
      target="$1"
      ;;
  esac
  shift
done

if [ -z "$target" ]; then
  usage >&2
  exit 2
fi

case "$target" in
  *:*) SERIAL="$target" ;;
  *) SERIAL="$target:$DEFAULT_PORT" ;;
esac

# ── Tools ────────────────────────────────────────────────────────────────────

command -v curl > /dev/null || die "curl is not installed"

ADB="$(command -v adb || true)"
if [ -z "$ADB" ]; then
  for sdk in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}" "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; do
    if [ -n "$sdk" ] && [ -x "$sdk/platform-tools/adb" ]; then
      ADB="$sdk/platform-tools/adb"
      break
    fi
  done
fi
[ -n "$ADB" ] || die "adb not found: install the Android platform tools or put adb on your PATH"

# ── Connect ──────────────────────────────────────────────────────────────────

info "Connecting to $SERIAL"
"$ADB" connect "$SERIAL" < /dev/null > /dev/null 2>&1 || true

state=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  state="$(box get-state 2>&1 | tr -d '\r' || true)"
  [ "$state" = "device" ] && break
  sleep 1
done

if [ "$state" != "device" ]; then
  case "$state" in
    *unauthorized*)
      die "$SERIAL has not authorized this computer: accept the 'Allow USB debugging?' prompt on the box and run this again"
      ;;
    *)
      die "could not connect to $SERIAL: check the IP, that the box is on this network and that network debugging is on (on Android 11+ wireless debugging, pair first with 'adb pair <ip>:<pairing-port>')"
      ;;
  esac
fi

model="$(box shell getprop ro.product.model 2> /dev/null | tr -d '\r' || true)"
info "Connected${model:+ to $model}"

# ── Which app ────────────────────────────────────────────────────────────────

apps=""
case "$app" in
  both) apps="operator tv" ;;
  operator | tv) apps="$app" ;;
  "")
    for candidate in operator tv; do
      describe "$candidate"
      if is_installed "$PACKAGE"; then apps="${apps:+$apps }$candidate"; fi
    done
    [ -n "$apps" ] || die "neither app is on $SERIAL yet, so say which one to install: operator, tv or both"
    ;;
esac

# ── Which release ────────────────────────────────────────────────────────────

if [ -n "$version" ]; then
  version="${version#"$TAG_PREFIX"}"
  version="${version#v}"
  tag="$TAG_PREFIX$version"
else
  # github.com/<repo>/releases/latest redirects to the newest release that is not a pre-release.
  latest_url="$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$REPO/releases/latest")" ||
    die "could not reach https://github.com/$REPO/releases/latest"
  tag="${latest_url##*/releases/tag/}"
  case "$tag" in
    "$TAG_PREFIX"*) version="${tag#"$TAG_PREFIX"}" ;;
    *) die "could not work out the latest release of $REPO (got '$latest_url'); pass --version" ;;
  esac
  info "Latest release: $version"
fi

# ── Download, check, install ─────────────────────────────────────────────────

workdir="$(mktemp -d "${TMPDIR:-/tmp}/adb-install-latest.XXXXXX")"
trap 'rm -rf "$workdir"' EXIT

if command -v sha256sum > /dev/null; then
  sha256_check() { sha256sum -c "$1"; }
else
  sha256_check() { shasum -a 256 -c "$1"; }
fi

for name in $apps; do
  describe "$name"
  apk="$ASSET-$version.apk"
  url="https://github.com/$REPO/releases/download/$tag"

  before="$(installed_version "$PACKAGE")"
  info "$LABEL: ${before:-not installed} -> $version"

  info "Downloading $apk"
  curl -fL --retry 3 --progress-bar -o "$workdir/$apk" "$url/$apk" ||
    die "could not download $url/$apk (is there a release $tag?)"
  curl -fsSL --retry 3 -o "$workdir/$apk.sha256" "$url/$apk.sha256" ||
    die "could not download $url/$apk.sha256"
  (cd "$workdir" && sha256_check "$apk.sha256" > /dev/null) ||
    die "$apk does not match its SHA-256: the download is damaged, not installing it"

  # A first install, as opposed to an update in place.
  fresh=false
  [ -n "$before" ] || fresh=true

  info "Installing on $SERIAL"
  if ! output="$(box install -r "$workdir/$apk" 2>&1)"; then
    case "$output" in
      *INSTALL_FAILED_UPDATE_INCOMPATIBLE*)
        # Signed with another key (a debug or Flutter build): Android only takes the release
        # after an uninstall, which also removes the app's data (its sign-in) and its grants.
        info "The $LABEL on the box is signed with another key: removing it, with its data, and installing again"
        box uninstall "$PACKAGE" > /dev/null 2>&1 || die "could not uninstall $PACKAGE from $SERIAL"
        fresh=true
        if ! output="$(box install -r "$workdir/$apk" 2>&1)"; then
          printf '%s\n' "$output" >&2
          die "adb install failed after the uninstall: the $LABEL is no longer on $SERIAL"
        fi
        ;;
      *INSTALL_FAILED_VERSION_DOWNGRADE*)
        printf '%s\n' "$output" >&2
        die "the box has a newer build of the $LABEL (${before:-unknown}) than $version; adb does not downgrade in place"
        ;;
      *)
        printf '%s\n' "$output" >&2
        die "adb install failed"
        ;;
    esac
  fi

  after="$(installed_version "$PACKAGE")"
  info "$LABEL is now ${after:-installed}"

  # The two grants that let the app update itself and reopen afterwards (docs/operator/DEPLOY.md,
  # "Let the app update itself"). Android forgets them on uninstall, and a first install never
  # had them. write-settings saves them now, not up to half an hour later.
  if $fresh; then
    if box shell appops set "$PACKAGE" REQUEST_INSTALL_PACKAGES allow > /dev/null 2>&1 &&
      box shell appops set "$PACKAGE" SYSTEM_ALERT_WINDOW allow > /dev/null 2>&1 &&
      box shell appops write-settings > /dev/null 2>&1; then
      info "Granted the $LABEL its self-update permissions"
    else
      printf 'warning: could not grant the %s its self-update permissions; see docs/operator/DEPLOY.md\n' "$LABEL" >&2
    fi
  fi

  if $launch; then
    started="$(box shell am start -n "$ACTIVITY" 2>&1 || true)"
    case "$started" in
      *Error*) printf 'warning: could not open the %s: %s\n' "$LABEL" "$started" >&2 ;;
      *) info "Opened the $LABEL" ;;
    esac
  fi
done

info "Done"

#!/bin/sh
# Checks a built image's public paths (public-page plan, QUMS-66): /tv and /operator answer a 302 to
# the latest release's fixed-name APKs, / can be indexed and every other path sends noindex.
# Usage: docker/check-image.sh <image>
set -eu

image=${1:?usage: check-image.sh <image>}
name=qms-image-check-$$
port=${PORT:-18080}
docker run -d --rm --name "$name" -p "$port:8080" "$image" >/dev/null
trap 'docker stop "$name" >/dev/null 2>&1 || true' EXIT

i=0
until curl -fs "http://127.0.0.1:$port/healthz" >/dev/null 2>&1; do
  i=$((i + 1))
  [ "$i" -lt 30 ] || { echo "image did not start" >&2; docker logs "$name" >&2; exit 1; }
  sleep 1
done

fail=0
headers() { curl -s -o /dev/null -D - "http://127.0.0.1:$port$1"; }
expect() { # <path> <grep pattern that must match the response headers> <why>
  if ! headers "$1" | tr -d '\r' | grep -Eiq "$2"; then
    echo "FAIL $1: $3" >&2
    fail=1
  else
    echo "ok   $1: $3"
  fi
}
reject() { # <path> <grep pattern that must not match> <why>
  if headers "$1" | tr -d '\r' | grep -Eiq "$2"; then
    echo "FAIL $1: $3" >&2
    fail=1
  else
    echo "ok   $1: $3"
  fi
}

repo=https://github.com/sousadax12/Queue-Management-System/releases/latest/download
expect /tv '^HTTP/1.1 302' "302"
expect /tv "^location: $repo/queue-display-tv\\.apk\$" "goes to the display app"
expect /operator '^HTTP/1.1 302' "302"
expect /operator "^location: $repo/queue-operator\\.apk\$" "goes to the operator app"
expect / '^HTTP/1.1 200' "the page answers"
reject / '^x-robots-tag' "the page can be indexed"
for path in /sign-in /pair/ABC123 /assets/none.js /healthz /tv /operator; do
  expect "$path" '^x-robots-tag: noindex' "sends noindex"
done
exit "$fail"

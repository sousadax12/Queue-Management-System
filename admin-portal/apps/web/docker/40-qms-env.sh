#!/bin/sh
# Runs from the nginx image's /docker-entrypoint.d/ at start. From the container's env it writes
#   /env.js        the VITE_* settings (window.__QMS_ENV__), which index.html loads first, and
#   proxy.conf     the nginx locations that make the portal's own domain Firebase's sign-in
#                  domain (/__/auth/, /__/firebase/init.json) and forward /api/ to the server.
# Values are checked before they reach nginx's config, so a typo cannot inject directives.
set -eu

out_dir=${QMS_ENV_DIR:-/tmp/qms-env}
mkdir -p "$out_dir"
{
  printf 'window.__QMS_ENV__ = {\n'
  env | grep '^VITE_[A-Z0-9_]*=' | sort | while IFS='=' read -r key value; do
    escaped=$(printf '%s' "$value" | sed 's/\\/\\\\/g; s/"/\\"/g; s/</\\u003c/g')
    printf '  "%s": "%s",\n' "$key" "$escaped"
  done
  printf '};\n'
} >"$out_dir/env.js"

echo "40-qms-env.sh: wrote $(grep -c '^  "' "$out_dir/env.js" || true) VITE_* settings to /env.js"

# A value with a newline would pass grep line by line and then write extra lines into the config.
valid() {
  case $2 in *'
'*) return 1 ;; esac
  printf '%s' "$2" | grep -Eq "$1"
}

# Hosts in proxy_pass are resolved once, at start, unless nginx resolves them per request through
# a resolver: a redeployed server container would keep its old address until the portal restarts.
resolv=${QMS_RESOLV_CONF:-/etc/resolv.conf}
nameserver=$(awk '/^nameserver[ \t]/ { print $2; exit }' "$resolv" 2>/dev/null || true)
case $nameserver in
*:*) nameserver="[$nameserver]" ;;
esac

project=${VITE_FIREBASE_PROJECT_ID:-}
api_key=${VITE_FIREBASE_API_KEY:-}
app_id=${VITE_FIREBASE_APP_ID:-}
upstream=${API_UPSTREAM:-}
proxy="$out_dir/proxy.conf"
: >"$proxy"
if [ -n "$nameserver" ]; then
  printf 'resolver %s valid=30s ipv6=off;\n\n' "$nameserver" >"$proxy"
fi

# Safari and installed apps cannot sign in through a third-party sign-in domain, so Firebase's
# handler is served from this domain. The SDK reads /__/firebase/init.json for the project config.
if [ -z "$nameserver" ]; then
  echo "40-qms-env.sh: no nameserver in $resolv; not proxying /__/auth/ or /api/" >&2
elif valid '^[a-z0-9-]+$' "$project" && valid '^[A-Za-z0-9_-]+$' "$api_key" &&
  valid '^[A-Za-z0-9:_-]+$' "$app_id"; then
  cat >>"$proxy" <<CONF
location /__/auth/ {
    set \$firebase_handler https://$project.firebaseapp.com;
    proxy_pass \$firebase_handler;
    proxy_set_header Host $project.firebaseapp.com;
    proxy_ssl_server_name on;
    proxy_ssl_name $project.firebaseapp.com;
    proxy_ssl_verify on;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
    proxy_ssl_verify_depth 3;
    proxy_hide_header X-Frame-Options;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header X-Content-Type-Options nosniff always;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex" always;
}

location = /__/firebase/init.json {
    default_type application/json;
    add_header X-Content-Type-Options nosniff always;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex" always;
    return 200 '{"apiKey":"$api_key","appId":"$app_id","authDomain":"\$host","projectId":"$project"}';
}

CONF
  echo "40-qms-env.sh: proxying /__/auth/ to $project.firebaseapp.com"
else
  echo "40-qms-env.sh: VITE_FIREBASE_PROJECT_ID, _API_KEY or _APP_ID is missing or malformed; not proxying /__/auth/" >&2
fi

if [ -z "$nameserver" ] || ! valid '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$' "$upstream"; then
  cat >>"$proxy" <<'CONF'
location /api/ {
    default_type application/json;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex" always;
    return 503 '{"error":"not_configured","message":"This portal has no server configured"}';
}
CONF
  echo "40-qms-env.sh: API_UPSTREAM is not set or is not like http://host:port; /api/ answers 503" >&2
else
  cat >>"$proxy" <<CONF
location /api/ {
    set \$api_upstream $upstream;
    proxy_pass \$api_upstream;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    add_header Cache-Control "no-store" always;
    add_header X-Robots-Tag "noindex" always;
}
CONF
  echo "40-qms-env.sh: proxying /api/ to $upstream"
fi

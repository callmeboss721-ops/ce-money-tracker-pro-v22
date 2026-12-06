#!/bin/sh
# Idempotent remote preparation script inside a Vercel Sandbox.
# Ensures Node.js >= 22.5 (required for built-in node:sqlite) and installs npm deps only when lockfile changes.
set -eu

ensure_node22() {
  if command -v node >/dev/null 2>&1; then
    maj=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
    min=$(node -p 'process.versions.node.split(".")[1]' 2>/dev/null || echo 0)
    if [ "$maj" -gt 22 ] || { [ "$maj" -eq 22 ] && [ "$min" -ge 5 ]; }; then
      return 0
    fi
  fi

  if [ -x /tmp/node22/bin/node ]; then
    export PATH="/tmp/node22/bin:$PATH"
    return 0
  fi

  echo "[prepare-sandbox] Bootstrapping Node.js v22.14.0 (linux-x64) for node:sqlite..."
  mkdir -p /tmp/node22
  curl -fsSL https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-x64.tar.xz | tar -xJ -C /tmp/node22 --strip-components=1
  export PATH="/tmp/node22/bin:$PATH"
}

ensure_node22
echo "[prepare-sandbox] Using Node $(node -v) & npm $(npm -v)"

lock_hash=$(sha256sum package-lock.json | awk '{print $1}')
stamp="node_modules/.lockfile.sha256"

if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$lock_hash" ]; then
  echo "[prepare-sandbox] node_modules up-to-date ($lock_hash)"
else
  echo "[prepare-sandbox] Installing dependencies via npm ci..."
  npm ci --no-audit --no-fund
  printf '%s' "$lock_hash" > "$stamp"
fi

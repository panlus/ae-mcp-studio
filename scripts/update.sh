#!/usr/bin/env bash
set -euo pipefail

NPM_REGISTRY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --registry)
      NPM_REGISTRY="${2:-}"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CEP_TARGET="$HOME/Library/Application Support/Adobe/CEP/extensions/com.aemcp.studio"

echo "=== AE MCP Studio macOS Updater ==="
echo "Repo: $REPO_ROOT"

echo "0. Checking environment..."
if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20.9.0+ is required but 'node' was not found in PATH. Install Node.js LTS from https://nodejs.org/ and re-run." >&2
  exit 1
fi
NODE_VER="$(node -v)"
if ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 20 || (major === 20 && minor >= 9) ? 0 : 1)'; then
  echo "Error: Node.js 20.9.0+ is required (found $NODE_VER). Please upgrade Node.js LTS and re-run." >&2
  exit 1
fi
echo "  [OK] Node.js $NODE_VER"

if ! command -v git >/dev/null 2>&1; then
  echo "Error: git is required for automatic updates." >&2
  exit 1
fi
if [ ! -d "$REPO_ROOT/.git" ]; then
  echo "Error: This folder is not a git clone ($REPO_ROOT). Re-install via 'git clone' to enable one-click updates." >&2
  exit 1
fi

lock_fingerprint() {
  local out=""
  for f in package.json package-lock.json; do
    if [ -f "$REPO_ROOT/$f" ]; then
      out="${out}$(shasum -a 256 "$REPO_ROOT/$f" | cut -d ' ' -f 1)|"
    fi
  done
  echo "$out"
}

cd "$REPO_ROOT"

if [ -n "$(git status --porcelain)" ]; then
  echo "Error: Local uncommitted changes detected in $REPO_ROOT. Commit/stash them first so update does not overwrite your edits." >&2
  exit 1
fi

BEFORE_REV="$(git rev-parse --short HEAD)"
BEFORE_DEPS="$(lock_fingerprint)"

echo "1. Pulling latest code (git pull --ff-only)..."
git pull --ff-only

AFTER_REV="$(git rev-parse --short HEAD)"
AFTER_DEPS="$(lock_fingerprint)"

if [ "$BEFORE_REV" = "$AFTER_REV" ]; then
  echo "  [OK] Already up to date ($AFTER_REV)."
else
  echo "  [OK] Updated: $BEFORE_REV -> $AFTER_REV"
fi

if [ ! -d "$REPO_ROOT/node_modules" ] || [ "$BEFORE_DEPS" != "$AFTER_DEPS" ]; then
  echo "2. Dependencies changed (or node_modules missing); running npm install..."
  if [ -n "$NPM_REGISTRY" ]; then
    npm install --registry="$NPM_REGISTRY"
  else
    npm install
  fi
  echo "  [OK] Dependencies updated."
else
  echo "2. Dependencies unchanged; skipping npm install."
fi

if [ -e "$CEP_TARGET" ]; then
  echo "3. [OK] CEP extension link present: $CEP_TARGET"
else
  echo "3. [WARN] CEP extension link missing; run bash ./scripts/install.sh to re-link."
fi

echo ""
echo "=== Update Complete ==="
echo "Next steps:"
echo "  1. If After Effects is open, click 'Reload JSX' (重载 JSX) in the AE MCP Studio panel (or reopen the panel if UI changed)."
echo "  2. Restart your AI client to load updated MCP server code."

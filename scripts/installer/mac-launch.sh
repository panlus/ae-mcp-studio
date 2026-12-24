#!/bin/sh
set -eu
unset NODE_OPTIONS NODE_PATH NODE_COMPILE_CACHE NODE_V8_COVERAGE
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
root=$(cd "$(dirname "$0")/../Resources/studio" && pwd -P)
if [ "$(/usr/bin/uname -m)" != arm64 ]; then
  /usr/bin/osascript -e 'display dialog "AE MCP Studio requires Apple silicon. 请使用 Apple 芯片的 Mac。" buttons {"OK"}'
  exit 1
fi
if [ "${1:-}" = "--verify" ]; then
  exec "$root/runtime/node" --no-global-search-paths "$root/scripts/verify-mac-runtime.mjs" --json
fi
exec "$root/runtime/node" --no-global-search-paths "$root/scripts/installer/mac-maintain.cjs"

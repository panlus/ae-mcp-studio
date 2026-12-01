#!/usr/bin/env bash
set -euo pipefail

CEP_TARGET="$HOME/Library/Application Support/Adobe/CEP/extensions/com.aemcp.studio"
if [ -L "$CEP_TARGET" ]; then
  rm "$CEP_TARGET"
  echo "Removed CEP symlink: $CEP_TARGET"
elif [ -e "$CEP_TARGET" ]; then
  echo "Target is not a symlink, refusing to delete: $CEP_TARGET" >&2
  exit 1
else
  echo "Nothing to remove at $CEP_TARGET"
fi

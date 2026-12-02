#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CEP_SOURCE="$REPO_ROOT/cep"
CEP_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions"
CEP_TARGET="$CEP_DIR/com.aemcp.studio"

if [ ! -f "$CEP_SOURCE/lib/CSInterface.js" ] || [ "$(shasum -a 256 "$CEP_SOURCE/lib/CSInterface.js" | cut -d ' ' -f 1)" != "d940cbc991553b4885d1b3b04d99c17f448041a738a12cc0b24ce688ace2d263" ]; then
  echo "Obtain Adobe CSInterface v11 directly from Adobe; see THIRD_PARTY_NOTICES.md. No settings changed." >&2
  exit 1
fi

echo "1. Enabling Adobe CEP PlayerDebugMode (CSXS.10 - CSXS.30)..."
for ver in $(seq 10 30); do
  defaults write "com.adobe.CSXS.${ver}" PlayerDebugMode 1
done

echo "2. Symlinking CEP extension..."
mkdir -p "$CEP_DIR"
if [ -L "$CEP_TARGET" ]; then
  rm "$CEP_TARGET"
elif [ -e "$CEP_TARGET" ]; then
  echo "Error: Non-symlink already exists at $CEP_TARGET" >&2
  exit 1
fi
ln -s "$CEP_SOURCE" "$CEP_TARGET"

SKILL_SOURCE="$REPO_ROOT/skills/ae-mcp-studio"
SKILL_DIR="$HOME/.agents/skills"
SKILL_TARGET="$SKILL_DIR/ae-mcp-studio"
if [ -d "$SKILL_SOURCE" ]; then
  echo "3. Symlinking agent craft skill..."
  mkdir -p "$SKILL_DIR"
  if [ -L "$SKILL_TARGET" ]; then
    rm "$SKILL_TARGET"
  fi
  if [ ! -e "$SKILL_TARGET" ]; then
    ln -s "$SKILL_SOURCE" "$SKILL_TARGET"
  fi
fi

echo "Installed CEP Symlink:"
echo "  $CEP_TARGET -> $CEP_SOURCE"
if [ -e "$SKILL_TARGET" ]; then
  echo "Installed Craft Skill Symlink:"
  echo "  $SKILL_TARGET -> $SKILL_SOURCE"
fi
echo ""
echo "MCP config snippet (stdio):"
echo "  \"ae-studio\": { \"command\": \"node\", \"args\": [\"$REPO_ROOT/server/index.mjs\"] }"
echo ""
echo "Next: Open After Effects -> Window -> Extensions -> AE MCP Studio"

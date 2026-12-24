#!/usr/bin/env bash
set -euo pipefail

SKIP_NPM=0
NPM_REGISTRY=""

while [ $# -gt 0 ]; do
  case "$1" in
    --skip-npm)
      SKIP_NPM=1
      shift
      ;;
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
CEP_SOURCE="$REPO_ROOT/cep"
CEP_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions"
CEP_TARGET="$CEP_DIR/com.aemcp.studio"
SERVER_ENTRY="$REPO_ROOT/server/index.mjs"

if [ ! -d "$CEP_SOURCE" ]; then
  echo "Error: CEP source directory not found: $CEP_SOURCE" >&2
  exit 1
fi

echo "=== AE MCP Studio macOS Installer ==="
echo "Repo: $REPO_ROOT"
echo ""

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

if command -v git >/dev/null 2>&1; then
  echo "  [OK] git found"
else
  echo "  [WARN] git not found (future one-click updates via scripts/update.sh require git)"
fi

if command -v ffmpeg >/dev/null 2>&1; then
  echo "  [OK] ffmpeg found"
else
  echo "  [WARN] ffmpeg not found in PATH (optional: core AE editing and frame/contact-sheet previews still work; audio beat analysis and MP4 previews need ffmpeg)"
fi

if [ "$SKIP_NPM" -eq 0 ] && [ ! -d "$REPO_ROOT/node_modules" ]; then
  echo "  [INFO] node_modules missing; running npm install..."
  if [ -n "$NPM_REGISTRY" ]; then
    (cd "$REPO_ROOT" && npm install --registry="$NPM_REGISTRY")
  else
    (cd "$REPO_ROOT" && npm install)
  fi
  echo "  [OK] npm dependencies installed"
elif [ -d "$REPO_ROOT/node_modules" ]; then
  echo "  [OK] node_modules present"
fi

echo ""
echo "1. Enabling Adobe CEP PlayerDebugMode (CSXS.10 - CSXS.30)..."
for ver in $(seq 10 30); do
  defaults write "com.adobe.CSXS.${ver}" PlayerDebugMode 1
done

echo "2. Symlinking CEP extension..."
mkdir -p "$CEP_DIR"
if [ -L "$CEP_TARGET" ]; then
  rm "$CEP_TARGET"
elif [ -e "$CEP_TARGET" ]; then
  echo "Error: Non-symlink already exists at $CEP_TARGET. Please inspect and remove it manually." >&2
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

echo ""
echo "=== Installation Complete ==="
echo "CEP Symlink:   $CEP_TARGET -> $CEP_SOURCE"
if [ -e "$SKILL_TARGET" ]; then
  echo "Skill Symlink: $SKILL_TARGET -> $SKILL_SOURCE"
fi
echo ""
echo "MCP config snippet (standard JSON - Claude / Cursor / Antigravity / Codex):"
echo "  \"ae-studio\": { \"command\": \"node\", \"args\": [\"$SERVER_ENTRY\"] }"
echo ""
echo "MCP config snippet (DeepSeek Harness - cordis.patch.yml):"
echo "  - id: mcp-ae-studio"
echo "    name: '@deepseek-ai/dsh-mcp-client'"
echo "    config:"
echo "      serverName: ae-studio"
echo "      transport: stdio"
echo "      command: node"
echo "      args: ['$SERVER_ENTRY']"
echo ""
echo "Required manual steps in After Effects:"
echo "  1. Preferences -> Scripting & Expressions -> enable 'Allow Scripts to Write Files and Access Network'"
echo "     (首选项 -> 脚本和表达式 -> 勾选「允许脚本写入文件和访问网络」)"
echo "  2. Restart AE -> Window -> Extensions -> AE MCP Studio (窗口 -> 扩展 -> AE MCP Studio)"

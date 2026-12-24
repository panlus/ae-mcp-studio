param(
  [string]$NpmRegistry = ""
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CepTarget = Join-Path $env:APPDATA "Adobe\CEP\extensions\com.aemcp.studio"

Write-Output "=== AE MCP Studio Windows Updater ==="
Write-Output "Repo: $RepoRoot"

Write-Output "0. Checking environment..."
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw "Node.js 20.9.0+ is required but 'node' was not found in PATH. Install Node.js LTS from https://nodejs.org/ and re-run."
}
$nodeVerRaw = (& node -v).Trim()
if ($nodeVerRaw -notmatch '^v(\d+\.\d+\.\d+)' -or [version]$Matches[1] -lt [version]'20.9.0') {
  throw "Node.js 20.9.0+ is required (found $nodeVerRaw). Please upgrade Node.js LTS and re-run."
}
Write-Output "  [OK] Node.js $nodeVerRaw"

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw "git is required for automatic updates. Install Git or re-run the setup flow."
}
if (-not (Test-Path (Join-Path $RepoRoot ".git"))) {
  throw "This folder is not a git clone ($RepoRoot). Re-install via 'git clone' to enable one-click updates."
}

function Get-LockFingerprint {
  $parts = @()
  foreach ($name in @("package.json", "package-lock.json")) {
    $p = Join-Path $RepoRoot $name
    if (Test-Path $p) {
      $parts += (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash
    }
  }
  return ($parts -join "|")
}

Push-Location $RepoRoot
try {
  $dirty = (& git status --porcelain)
  if ($dirty) {
    throw "Local uncommitted changes detected in $RepoRoot. Commit/stash them first so update does not overwrite your edits."
  }

  $beforeRev = (& git rev-parse --short HEAD).Trim()
  $beforeDeps = Get-LockFingerprint

  Write-Output "1. Pulling latest code (git pull --ff-only)..."
  & git pull --ff-only
  if ($LASTEXITCODE -ne 0) {
    throw "git pull failed (exit $LASTEXITCODE). Check network access to GitHub and retry."
  }

  $afterRev = (& git rev-parse --short HEAD).Trim()
  $afterDeps = Get-LockFingerprint

  if ($beforeRev -eq $afterRev) {
    Write-Output "  [OK] Already up to date ($afterRev)."
  } else {
    Write-Output "  [OK] Updated: $beforeRev -> $afterRev"
  }

  $needInstall = (-not (Test-Path (Join-Path $RepoRoot "node_modules"))) -or ($beforeDeps -ne $afterDeps)
  if ($needInstall) {
    Write-Output "2. Dependencies changed (or node_modules missing); running npm install..."
    if ($NpmRegistry) {
      & npm install --registry=$NpmRegistry
    } else {
      & npm install
    }
    if ($LASTEXITCODE -ne 0) {
      throw "npm install failed (exit $LASTEXITCODE). Retry with -NpmRegistry https://registry.npmmirror.com"
    }
    Write-Output "  [OK] Dependencies updated."
  } else {
    Write-Output "2. Dependencies unchanged; skipping npm install."
  }
} finally {
  Pop-Location
}

if (Test-Path $CepTarget) {
  Write-Output "3. [OK] CEP extension link present: $CepTarget"
} else {
  Write-Output "3. [WARN] CEP extension link missing; run scripts\install.ps1 to re-link."
}

Write-Output ""
Write-Output "=== Update Complete ==="
Write-Output "Next steps:"
Write-Output "  1. If After Effects is open, click 'Reload JSX' (重载 JSX) in the AE MCP Studio panel (or reopen the panel if UI changed)."
Write-Output "  2. Restart your AI client (e.g. DeepSeek Harness / Claude / Cursor / Antigravity) to load updated MCP server code."

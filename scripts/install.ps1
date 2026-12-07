param(
  [switch]$SkipNpm,
  [string]$NpmRegistry = ""
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CepSource = Join-Path $RepoRoot "cep"
$CepTargetDir = Join-Path $env:APPDATA "Adobe\CEP\extensions"
$CepTarget = Join-Path $CepTargetDir "com.aemcp.studio"
$ServerEntry = Join-Path $RepoRoot "server\index.mjs"
$ServerEntryJson = $ServerEntry -replace '\\', '\\'
$ServerEntryPosix = $ServerEntry -replace '\\', '/'

if (-not (Test-Path $CepSource)) {
  throw "CEP source directory not found: $CepSource"
}

Write-Output "=== AE MCP Studio Windows Installer ==="
Write-Output "Repo: $RepoRoot"
Write-Output ""

# 0. Environment preflight
Write-Output "0. Checking environment..."
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw "Node.js 18+ is required but 'node' was not found in PATH. Install Node.js LTS from https://nodejs.org/ and re-run."
}
$nodeVerRaw = (& node -v).Trim()
$nodeMajor = 0
if ($nodeVerRaw -match '^v(\d+)') {
  $nodeMajor = [int]$Matches[1]
}
if ($nodeMajor -lt 18) {
  throw "Node.js 18+ is required (found $nodeVerRaw). Please upgrade Node.js LTS and re-run."
}
Write-Output "  [OK] Node.js $nodeVerRaw"

$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if ($gitCmd) {
  Write-Output "  [OK] git found"
} else {
  Write-Output "  [WARN] git not found (future one-click updates via scripts/update.ps1 require git)"
}

$ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($ffmpegCmd) {
  Write-Output "  [OK] ffmpeg found"
} else {
  Write-Output "  [WARN] ffmpeg not found in PATH (optional: core AE editing and frame/contact-sheet previews still work; audio beat analysis and MP4 previews need ffmpeg)"
}

$NodeModulesDir = Join-Path $RepoRoot "node_modules"
if (-not $SkipNpm -and -not (Test-Path $NodeModulesDir)) {
  Write-Output "  [INFO] node_modules missing; running npm install..."
  Push-Location $RepoRoot
  try {
    if ($NpmRegistry) {
      & npm install --registry=$NpmRegistry
    } else {
      & npm install
    }
    if ($LASTEXITCODE -ne 0) {
      throw "npm install failed (exit $LASTEXITCODE). If network is slow, retry with: -NpmRegistry https://registry.npmmirror.com"
    }
  } finally {
    Pop-Location
  }
  Write-Output "  [OK] npm dependencies installed"
} elseif (Test-Path $NodeModulesDir) {
  Write-Output "  [OK] node_modules present"
}

Write-Output ""
Write-Output "1. Enabling Adobe CEP PlayerDebugMode (CSXS.10 - CSXS.30)..."
10..30 | ForEach-Object {
  $regPath = "HKCU:\Software\Adobe\CSXS.$_"
  if (-not (Test-Path $regPath)) {
    New-Item -Path $regPath -Force | Out-Null
  }
  New-ItemProperty -Path $regPath -Name "PlayerDebugMode" -Value "1" -PropertyType String -Force | Out-Null
}

Write-Output "2. Linking CEP extension..."
New-Item -ItemType Directory -Force -Path $CepTargetDir | Out-Null
if (Test-Path $CepTarget) {
  $item = Get-Item $CepTarget -Force
  if ($item.LinkType -eq "Junction" -or $item.LinkType -eq "SymbolicLink") {
    Remove-Item $CepTarget -Force
  } else {
    throw "Existing non-symlink folder at $CepTarget. Please inspect and remove it manually."
  }
}
New-Item -ItemType Junction -Path $CepTarget -Target $CepSource | Out-Null

$SkillSource = Join-Path $RepoRoot "skills\ae-mcp-studio"
$AgentsSkillDir = Join-Path $env:USERPROFILE ".agents\skills"
$SkillTarget = Join-Path $AgentsSkillDir "ae-mcp-studio"
if (Test-Path $SkillSource) {
  Write-Output "3. Linking agent craft skill..."
  New-Item -ItemType Directory -Force -Path $AgentsSkillDir | Out-Null
  if (Test-Path $SkillTarget) {
    $sItem = Get-Item $SkillTarget -Force
    if ($sItem.LinkType -eq "Junction" -or $sItem.LinkType -eq "SymbolicLink") {
      Remove-Item $SkillTarget -Force
    }
  }
  if (-not (Test-Path $SkillTarget)) {
    New-Item -ItemType Junction -Path $SkillTarget -Target $SkillSource | Out-Null
  }
}

Write-Output ""
Write-Output "=== Installation Complete ==="
Write-Output "CEP Junction:   $CepTarget -> $CepSource"
if (Test-Path $SkillTarget) {
  Write-Output "Skill Junction: $SkillTarget -> $SkillSource"
}
Write-Output ""
Write-Output "MCP config snippet (standard JSON - Claude / Cursor / Antigravity / Codex):"
Write-Output ('  "ae-studio": { "command": "node", "args": ["' + $ServerEntryJson + '"] }')
Write-Output ""
Write-Output "MCP config snippet (DeepSeek Harness - cordis.patch.yml):"
Write-Output "  - id: mcp-ae-studio"
Write-Output "    name: '@deepseek-ai/dsh-mcp-client'"
Write-Output "    config:"
Write-Output "      serverName: ae-studio"
Write-Output "      transport: stdio"
Write-Output "      command: node"
Write-Output ('      args: [''' + $ServerEntryPosix + ''']')
Write-Output ""
Write-Output "Required manual steps in After Effects:"
Write-Output "  1. Preferences -> Scripting & Expressions -> enable 'Allow Scripts to Write Files and Access Network'"
Write-Output "     (首选项 -> 脚本和表达式 -> 勾选「允许脚本写入文件和访问网络」)"
Write-Output "  2. Restart AE -> Window -> Extensions -> AE MCP Studio (窗口 -> 扩展 -> AE MCP Studio)"

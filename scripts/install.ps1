$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CepSource = Join-Path $RepoRoot "cep"
$CepTargetDir = Join-Path $env:APPDATA "Adobe\CEP\extensions"
$CepTarget = Join-Path $CepTargetDir "com.aemcp.studio"
$ServerEntry = Join-Path $RepoRoot "server\index.mjs"

if (-not (Test-Path $CepSource)) {
  throw "CEP source directory not found: $CepSource"
}

$AdobeLibrary = Join-Path $CepSource "lib/CSInterface.js"
if (-not (Test-Path -LiteralPath $AdobeLibrary -PathType Leaf)) {
  throw "Obtain Adobe CSInterface v11 directly from Adobe first; see THIRD_PARTY_NOTICES.md. No settings changed."
}
if ((Get-FileHash -LiteralPath $AdobeLibrary -Algorithm SHA256).Hash -ne "D940CBC991553B4885D1B3B04D99C17F448041A738A12CC0B24CE688ACE2D263") {
  throw "Unexpected Adobe library checksum; see THIRD_PARTY_NOTICES.md. No settings changed."
}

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

Write-Output "Installed CEP Junction:"
Write-Output "  $CepTarget -> $CepSource"
if (Test-Path $SkillTarget) {
  Write-Output "Installed Craft Skill Junction:"
  Write-Output "  $SkillTarget -> $SkillSource"
}
Write-Output ""
Write-Output "MCP config snippet (stdio):"
Write-Output ('  "ae-studio": { "command": "node", "args": ["' + ($ServerEntry -replace '\\', '\\') + '"] }')
Write-Output ""
Write-Output "Next: Open After Effects -> Window -> Extensions -> AE MCP Studio"

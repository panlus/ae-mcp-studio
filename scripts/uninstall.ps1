$ErrorActionPreference = "Stop"
$CepTarget = Join-Path $env:APPDATA "Adobe\CEP\extensions\com.aemcp.studio"
if (Test-Path $CepTarget) {
  $item = Get-Item $CepTarget -Force
  if ($item.LinkType -eq "Junction" -or $item.LinkType -eq "SymbolicLink") {
    Remove-Item $CepTarget -Force
    Write-Output "Removed CEP junction: $CepTarget"
  } else {
    throw "Target is not a junction/symlink, refusing to delete: $CepTarget"
  }
} else {
  Write-Output "Nothing to remove at $CepTarget"
}

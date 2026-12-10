param(
  [ValidateSet('Install', 'Uninstall')][string]$Mode = 'Install',
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Arguments
)
$ErrorActionPreference = 'Stop'
$candidates = @()
$cmd = Get-Command node -CommandType Application -ErrorAction SilentlyContinue
if ($cmd) { $candidates += $cmd.Source }
$appData = if ($env:APPDATA) { $env:APPDATA } else { Join-Path $env:USERPROFILE 'AppData\Roaming' }
$candidates += (Join-Path $appData 'Antigravity\bin\agy-node.cmd')

$runtime = $null
foreach ($c in $candidates) {
  if (-not (Test-Path -LiteralPath $c)) { continue }
  $ver = & $c --version 2>$null
  if ($LASTEXITCODE -eq 0 -and "$ver".Trim() -match '^v(\d+)\.') {
    if ([int]$Matches[1] -ge 22) { $runtime = $c; break }
  }
}
if (-not $runtime) {
  throw '未找到可用的 Node.js 22+。请安装 Node.js 22 或更高版本，或先启动一次 Antigravity。'
}

$script = if ($Mode -eq 'Uninstall') { 'scripts/uninstall.mjs' } else { 'scripts/install.mjs' }
& $runtime (Join-Path $PSScriptRoot $script) @Arguments
exit $LASTEXITCODE

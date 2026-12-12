# Signs X-Wall privately ("unlisted") with Mozilla so regular Firefox keeps it
# installed, then opens the signed .xpi in Firefox to install it.
#
#   powershell -ExecutionPolicy Bypass -File scripts\sign-firefox.ps1
#
# You'll be asked for your addons.mozilla.org API credentials
# (https://addons.mozilla.org/developers/addon/api/key/). The secret is read
# masked, kept only in this process's environment, and never written to disk.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

$manifest = Get-Content manifest.json -Raw | ConvertFrom-Json
Write-Host "Signing X-Wall $($manifest.version) for Firefox (unlisted: private to you, nothing is published)." -ForegroundColor Cyan
Write-Host ""

$issuer = if ($env:WEB_EXT_API_KEY) { $env:WEB_EXT_API_KEY } else { (Read-Host "JWT issuer (looks like user:12345:67)").Trim() }
if ($issuer -notmatch '^user:\d+:\d+$') { throw "That doesn't look like a JWT issuer (expected user:12345:67)." }

$secret = $env:WEB_EXT_API_SECRET
if (-not $secret) {
  $secure = Read-Host "JWT secret (input hidden)" -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $secret = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
if (-not $secret) { throw "No secret given." }

$env:WEB_EXT_API_KEY = $issuer
$env:WEB_EXT_API_SECRET = $secret
try {
  Write-Host ""
  Write-Host "Uploading to Mozilla for signing. Automatic review usually takes 1-10 minutes; keep this window open." -ForegroundColor Cyan
  npx --yes web-ext@8 sign --channel=unlisted --approval-timeout=1800000
  if ($LASTEXITCODE -ne 0) { throw "Signing failed (see the messages above)." }
} finally {
  Remove-Item Env:WEB_EXT_API_SECRET -ErrorAction SilentlyContinue
  Remove-Item Env:WEB_EXT_API_KEY -ErrorAction SilentlyContinue
}

$xpi = Get-ChildItem web-ext-artifacts -Filter *.xpi | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $xpi) { throw "Signed, but no .xpi found in web-ext-artifacts." }
Write-Host ""
Write-Host "Signed: $($xpi.FullName)" -ForegroundColor Green

$firefox = @("$env:ProgramFiles\Mozilla Firefox\firefox.exe", "${env:ProgramFiles(x86)}\Mozilla Firefox\firefox.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($firefox) {
  Write-Host "Opening it in Firefox: click 'Add' in the prompt that appears." -ForegroundColor Green
  Start-Process $firefox -ArgumentList "`"$($xpi.FullName)`""
} else {
  Write-Host "Install it from Firefox: about:addons -> gear icon -> Install Add-on From File."
}

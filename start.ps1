# start.ps1 - starts I Am the Music Man in one go (Proposed).
#
# Asks for any missing keys with hidden typing, starts the server hidden in the background,
# opens the music screen full screen and closes this window.
# Keys are never written to a file in this folder. If you choose to remember them, they are kept
# as Windows user environment variables (your Windows account settings).
#
#   .\start.ps1          real game
#   .\start.ps1 -Dev     test mode: no keys needed
#   .\start.ps1 -Stop    stops the game
#   .\start.ps1 -Forget  removes remembered keys from this Windows account

param([switch]$Dev, [switch]$Stop, [switch]$Forget, [int]$Port = 8889)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$keys = 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'ANTHROPIC_API_KEY'
$log = Join-Path $PSScriptRoot 'server.log'
$errLog = Join-Path $PSScriptRoot 'server-error.log'

if ($Forget) {
  foreach ($k in $keys) { [Environment]::SetEnvironmentVariable($k, $null, 'User') }
  Write-Host 'Remembered keys removed from this Windows account.'
  exit 0
}

# The music screen opens in its own browser profile, kept outside this folder, so this script
# can close its own window without touching your other browser windows.
$profileDir = Join-Path $env:LOCALAPPDATA 'MusicMan\browser'

# Closes every earlier copy: game servers started from any folder named music-man\server\index.js
# (by this script or typed into PowerShell), anything else node-based on the port, and the music
# screen window this script opened. Returns $false if a different program holds the port.
function Stop-OldCopies {
  $closed = 0
  $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue
  foreach ($p in $procs) {
    $cmd = [string]$p.CommandLine
    $isGame = $p.Name -eq 'node.exe' -and $cmd -match 'server[\\/]index\.js'
    $isScreen = ($p.Name -eq 'chrome.exe' -or $p.Name -eq 'msedge.exe') -and $cmd.Contains($profileDir)
    if ($isGame -or $isScreen) {
      Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
      $closed++
    }
  }
  $busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  foreach ($id in @($busy | Select-Object -ExpandProperty OwningProcess -Unique)) {
    $proc = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'node') {
      Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
      $closed++
    } elseif ($proc) {
      Write-Host "Port $Port is being used by $($proc.ProcessName). Close it, or run .\start.ps1 -Port 8890" -ForegroundColor Red
      return $false
    }
  }
  if ($closed) { Write-Host 'Closed the earlier copy of the game.'; Start-Sleep -Seconds 1 }
  return $true
}

if ($Stop) {
  if (Stop-OldCopies) { Write-Host 'I Am the Music Man has stopped.' }
  exit 0
}

# Close any earlier copies first, before anything else.
if (-not (Stop-OldCopies)) { exit 1 }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js is not installed. Get version 22 or later from https://nodejs.org and run this again.' -ForegroundColor Red
  exit 1
}

$env:PORT = "$Port"

# Asks for one key with hidden typing.
function Read-Key($name) {
  $secure = Read-Host "Paste your $name (hidden)" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

# 'ok', 'bad' (the service turned the key down) or 'unknown' (no answer, so carry on).
function Get-Status($err) {
  $r = $err.Exception.Response
  if (-not $r) { return 'unknown' }
  $code = [int]$r.StatusCode
  if ($code -eq 400 -or $code -eq 401 -or $code -eq 403) { return 'bad' }
  return 'unknown'
}

# Anthropic: list models with the key (verify against current Anthropic API docs).
function Test-Anthropic($key) {
  try {
    Invoke-WebRequest -Uri 'https://api.anthropic.com/v1/models' -UseBasicParsing -TimeoutSec 10 `
      -Headers @{ 'x-api-key' = $key; 'anthropic-version' = '2023-06-01' } | Out-Null
    return 'ok'
  } catch { return Get-Status $_ }
}

# Spotify: ask for an app token with the Client ID and Secret (verify against current Spotify docs).
function Test-Spotify($id, $secret) {
  try {
    $basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("${id}:${secret}"))
    Invoke-WebRequest -Uri 'https://accounts.spotify.com/api/token' -Method Post -UseBasicParsing -TimeoutSec 10 `
      -Headers @{ Authorization = "Basic $basic" } -ContentType 'application/x-www-form-urlencoded' `
      -Body 'grant_type=client_credentials' | Out-Null
    return 'ok'
  } catch { return Get-Status $_ }
}

if ($Dev) {
  $env:DEV = '1'
} else {
  Remove-Item Env:DEV -ErrorAction SilentlyContinue
  $vals = @{}
  $remembered = @{}
  $asked = $false
  foreach ($k in $keys) {
    $v = [Environment]::GetEnvironmentVariable($k, 'Process')
    if (-not $v) { $v = [Environment]::GetEnvironmentVariable($k, 'User'); $remembered[$k] = [bool]$v }
    if (-not $v) { $v = Read-Key $k; $asked = $true }
    $vals[$k] = $v
  }

  # Check the keys still work. If one has expired or been replaced, ask for a new one (3 tries).
  Write-Host 'Checking your keys...'
  for ($try = 1; $try -le 3; $try++) {
    $s = Test-Spotify $vals['SPOTIFY_CLIENT_ID'] $vals['SPOTIFY_CLIENT_SECRET']
    if ($s -ne 'bad') { break }
    Write-Host 'Spotify did not accept your Client ID and Secret. Copy them again from the Spotify developer dashboard.' -ForegroundColor Yellow
    $vals['SPOTIFY_CLIENT_ID'] = Read-Key 'SPOTIFY_CLIENT_ID'
    $vals['SPOTIFY_CLIENT_SECRET'] = Read-Key 'SPOTIFY_CLIENT_SECRET'
    $asked = $true
  }
  if ($s -eq 'bad') { Write-Host 'Spotify still turned the keys down. Check them and try again.' -ForegroundColor Red; exit 1 }
  for ($try = 1; $try -le 3; $try++) {
    $a = Test-Anthropic $vals['ANTHROPIC_API_KEY']
    if ($a -ne 'bad') { break }
    Write-Host 'Anthropic did not accept your API key. It may have expired. Make a new one in the Claude Console.' -ForegroundColor Yellow
    $vals['ANTHROPIC_API_KEY'] = Read-Key 'ANTHROPIC_API_KEY'
    $asked = $true
  }
  if ($a -eq 'bad') { Write-Host 'Anthropic still turned the key down. Check it and try again.' -ForegroundColor Red; exit 1 }
  if ($s -eq 'unknown' -or $a -eq 'unknown') { Write-Host 'Could not check every key (no internet answer). Starting anyway.' -ForegroundColor Yellow }
  else { Write-Host 'Keys OK.' }

  foreach ($k in $keys) { Set-Item -Path "Env:$k" -Value $vals[$k] }
  if ($asked) {
    if ($remembered.Values -contains $true) {
      # Keys were remembered before, so replace the remembered ones with the new ones.
      foreach ($k in $keys) { [Environment]::SetEnvironmentVariable($k, $vals[$k], 'User') }
      Write-Host 'Updated the keys remembered on this laptop.'
    } else {
      $keep = Read-Host 'Remember these keys on this laptop so you are not asked again? (y/n)'
      if ($keep -match '^[yY]') {
        foreach ($k in $keys) { [Environment]::SetEnvironmentVariable($k, $vals[$k], 'User') }
        Write-Host 'Saved to your Windows account. Run .\start.ps1 -Forget to remove them.'
      }
    }
  }
}

# Start the server hidden. It keeps running after this window closes.
# The logs hold only the start-up lines and errors, never the keys.
Write-Host 'Starting I Am the Music Man...' -ForegroundColor Magenta
Start-Process -FilePath 'node' -ArgumentList 'server/index.js' -WorkingDirectory $PSScriptRoot `
  -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $errLog | Out-Null

# Wait until it answers, for up to 20 seconds.
$url = "http://127.0.0.1:$Port"
$up = $false
for ($i = 0; $i -lt 40 -and -not $up; $i++) {
  Start-Sleep -Milliseconds 500
  try { Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 | Out-Null; $up = $true } catch { }
}
if (-not $up) {
  Write-Host 'The game did not start. This is what it said:' -ForegroundColor Red
  if (Test-Path $log) { Get-Content $log }
  if (Test-Path $errLog) { Get-Content $errLog }
  exit 1
}
Get-Content $log

# Open the music screen full screen: Chrome if installed, otherwise Edge. F11 leaves full screen.
$browsers = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)
$browser = $browsers | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($browser) {
  Start-Process -FilePath $browser -ArgumentList "--user-data-dir=`"$profileDir`"", '--no-first-run', '--no-default-browser-check', '--start-fullscreen', $url
}
else { Start-Process $url }

Write-Host ''
Write-Host 'Game running. Press F11 to leave full screen. Double-click Stop Music Man.cmd when you are done.' -ForegroundColor Magenta
Start-Sleep -Seconds 3
exit 0

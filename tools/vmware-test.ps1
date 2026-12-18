param(
  [string]$Vmx = (Join-Path $PSScriptRoot '..\vmware\noctis-linux-0.1.0\noctis-linux.vmx'),
  [string]$Vmrun = 'vmrun'
)
$ErrorActionPreference = 'Stop'
$Vmx = (Resolve-Path $Vmx).Path
$dir = Split-Path -Parent $Vmx
$serial = Join-Path $dir 'serial.log'
$vmrun = $Vmrun
if (-not (Get-Command $vmrun -ErrorAction SilentlyContinue) -and -not (Test-Path $vmrun)) { throw ('vmrun not found: ' + $vmrun) }

function Read-SharedText([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return '' }
  try {
    $stream = [System.IO.File]::Open($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try {
      $reader = New-Object System.IO.StreamReader($stream)
      return $reader.ReadToEnd()
    } finally { $stream.Dispose() }
  } catch { return '' }
}

if (Test-Path $serial) { Clear-Content -LiteralPath $serial -ErrorAction SilentlyContinue }

Write-Output ('starting ' + $Vmx)
& $vmrun -T ws start $Vmx nogui
Write-Output ('vmrun start exit=' + $LASTEXITCODE)
if ($LASTEXITCODE -ne 0) { throw 'vmrun start failed' }

try {
  $deadline = (Get-Date).AddSeconds(180)
  $ready = $false
  while ((Get-Date) -lt $deadline) {
    $text = Read-SharedText $serial
    if ($text.Contains('[[NOCTIS_READY]]')) { $ready = $true; break }
    Start-Sleep -Seconds 2
  }
  $text = Read-SharedText $serial
  Write-Output $text
  if (-not $ready) { throw 'serial.log did not reach [[NOCTIS_READY]]' }

  if ($text -notmatch 'eth0=([0-9.]+)/') { throw 'could not find guest eth0 address in serial.log' }
  $ip = $Matches[1]
  Write-Output ('guest ip=' + $ip)

  $response = Invoke-WebRequest -Uri ('http://' + $ip + ':8080/whoami') -UseBasicParsing -TimeoutSec 15
  Write-Output ('HTTP ' + [int]$response.StatusCode + ' ' + $response.Content)
  if ($response.Content -notmatch '"pid":1') { throw 'whoami JSON did not report pid 1' }
  Write-Output 'VMWARE PASS'
}
finally {
  & $vmrun -T ws stop $Vmx hard 2>&1 | Out-String
  Write-Output ('vmrun stop exit=' + $LASTEXITCODE)
}

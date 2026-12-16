# Print Calc Pro 3.1 - post-install check (PowerShell, no admin needed)
# Usage:  powershell -ExecutionPolicy Bypass -File verify-install.ps1
# Open the app first (Start menu or desktop icon), then run this.
$ErrorActionPreference = 'Continue'
$fail = 0
function Check($name, $ok, $detail) {
  if ($ok) { Write-Host ("PASS  " + $name) -ForegroundColor Green }
  else { Write-Host ("FAIL  " + $name + "  " + $detail) -ForegroundColor Red; $script:fail++ }
}
$inst = $null
try { $inst = (Get-ItemProperty 'HKCU:\Software\PrintCalcPro' -ErrorAction Stop).InstallDir } catch {}
if (-not $inst) { $inst = Join-Path $env:LOCALAPPDATA 'Programs\PrintCalcPro' }
Check 'Install folder exists' (Test-Path $inst) $inst
$exe = Join-Path $inst 'Print Calc Pro.exe'
$need = @('Print Calc Pro.exe','resources\app\main.js','resources\app\Print-Calc-Pro.html',
          'resources\app\server\server.js','resources\app\server\db.js','resources\app\shared\pricing.js',
          'resources\app\server\runtime\cloudflared.exe','Uninstall.exe')
foreach ($f in $need) { Check ("File " + $f) (Test-Path (Join-Path $inst $f)) 'missing' }
# The program's own Node runtime
$ver = $null
try { $env:ELECTRON_RUN_AS_NODE = '1'; $ver = & $exe -e "console.log(process.version)" 2>$null } catch {}
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
Check 'Built-in runtime runs' ([bool]$ver) 'Print Calc Pro.exe did not run (antivirus?)'
if ($ver) { Write-Host ("      runtime " + $ver) }
# Server answering (the app picks a free port from 8080 to 8090)
$health = $null; $port = $null
foreach ($p in 8080..8090) {
  try {
    $r = Invoke-RestMethod -Uri ("http://127.0.0.1:" + $p + "/api/health") -TimeoutSec 2 -ErrorAction Stop
    if ($r) { $health = $r; $port = $p; break }
  } catch {}
}
Check 'App server is running (open the app first)' ([bool]$health) 'no answer on ports 8080-8090'
if ($health) { Write-Host ("      port " + $port) }
$data = Join-Path $env:APPDATA 'PrintCalcPro\data'
Check 'Data folder exists' (Test-Path $data) $data
Check 'Database file exists' (Test-Path (Join-Path $data 'print-calc-pro.sqlite')) 'open the app once first'
Check 'Log file exists' (Test-Path (Join-Path $data 'logs\app.log')) ''
Write-Host ''
if ($fail -eq 0) { Write-Host 'VERIFY OK' -ForegroundColor Green; exit 0 }
else { Write-Host ("VERIFY FAILED (" + $fail + " problem(s))") -ForegroundColor Red; exit 1 }

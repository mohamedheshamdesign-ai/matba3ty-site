param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$secretPath = Join-Path $PSScriptRoot '..\.data\owner-access\initial-admin.dpapi'
$encrypted = Get-Content -LiteralPath $secretPath -Raw | ConvertTo-SecureString
$credential = New-Object System.Management.Automation.PSCredential('admin', $encrypted)
Add-Type -AssemblyName System.Windows.Forms
$window = New-Object Windows.Forms.Form
$window.Text = 'Matba3ty owner-only initial access'
$window.ClientSize = New-Object Drawing.Size(470,230)
$window.StartPosition = 'CenterScreen'
$note = New-Object Windows.Forms.Label
$note.SetBounds(16,16,438,60)
$note.Text = 'Username: admin. Change the initial password on first login. This opens the verified hosted review administration while the public-domain switch is pending. Keep this Windows account private and close this window when finished.'
$box = New-Object Windows.Forms.TextBox
$box.SetBounds(16,90,345,27)
$box.ReadOnly = $true
$box.UseSystemPasswordChar = $true
$box.Text = $credential.GetNetworkCredential().Password
$toggle = New-Object Windows.Forms.CheckBox
$toggle.Text = 'Show'
$toggle.SetBounds(375,90,78,27)
$toggle.Add_CheckedChanged({ $box.UseSystemPasswordChar = !$toggle.Checked })
$window.Add_Deactivate({ $toggle.Checked = $false })
$open = New-Object Windows.Forms.Button
$open.SetBounds(16,145,438,42)
$open.Text = 'Open verified administration'
$open.Add_Click({ Start-Process -FilePath 'https://prelaunch-review--matba3ty-demo-f1562b86.netlify.app/admin' })
$window.Controls.AddRange(@($note,$box,$toggle,$open))
if ($CheckOnly) {
  if (!$box.UseSystemPasswordChar -or $box.Text.Length -lt 8) { throw 'Private handoff unavailable' }
  $toggle.Checked = $true
  if ($box.UseSystemPasswordChar) { throw 'Reveal control failed' }
  $toggle.Checked = $false
  if (!$box.UseSystemPasswordChar) { throw 'Masking control failed' }
  Write-Output 'Owner-only encrypted initial access and masking controls passed.'
} else { [void]$window.ShowDialog() }
$box.Text = ''
$window.Dispose()

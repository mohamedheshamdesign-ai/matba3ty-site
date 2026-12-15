param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$directory = (Resolve-Path (Join-Path $PSScriptRoot '..\.data\staging-tools')).Path
$previewHost = 'preview--matba3ty-demo-f1562b86.netlify.app'
$previewUrl = "https://$previewHost/"
$browser = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
function Get-PreviewBrowserArguments([string]$profile) {
  # Per-process routing for this host only. Keep certificate checks active.
  return @("--user-data-dir=`"$profile`"", '--no-first-run', '--no-default-browser-check', "--host-resolver-rules=`"MAP $previewHost 18.208.88.157`"", $previewUrl, "${previewUrl}admin")
}
function Get-PrivatePreviewPassword([string]$label) {
  $path = Join-Path $directory "$label.dpapi"
  $encrypted = Get-Content -LiteralPath $path -Raw | ConvertTo-SecureString
  $credential = New-Object System.Management.Automation.PSCredential('preview', $encrypted)
  return $credential.GetNetworkCredential().Password
}
Add-Type -AssemblyName System.Windows.Forms
$window = New-Object Windows.Forms.Form
$window.Text = 'Matba3ty private preview'
$window.ClientSize = New-Object Drawing.Size(455,293)
$window.StartPosition = 'CenterScreen'
$hidePasswords = {
  foreach ($control in $window.Controls) {
    if ($control -is [Windows.Forms.CheckBox]) { $control.Checked = $false }
  }
}
$window.Add_Deactivate($hidePasswords)
$note = New-Object Windows.Forms.Label
$note.SetBounds(16,16,425,56)
$note.Text = "Use the first password to open the preview. For /admin, sign in as preview-owner with the second password. Keep both private. Close this window when finished."
$window.Controls.Add($note)
foreach ($entry in @(@('gate','Preview password'), @('owner','Admin password'))) {
  $line = if ($entry[0] -eq 'gate') { 75 } else { 135 }
  $label = New-Object Windows.Forms.Label
  $label.Text = $entry[1]
  $label.SetBounds(16,$line,340,18)
  $box = New-Object Windows.Forms.TextBox
  $box.SetBounds(16,($line+20),330,27)
  $box.ReadOnly = $true
  $box.UseSystemPasswordChar = $true
  $box.Text = Get-PrivatePreviewPassword $entry[0]
  $toggle = New-Object Windows.Forms.CheckBox
  $toggle.Text = 'Show'
  $toggle.SetBounds(360,($line+18),78,25)
  $toggle.Tag = $box
  $toggle.Add_CheckedChanged({ $this.Tag.UseSystemPasswordChar = !$this.Checked })
  $window.Controls.AddRange(@($label,$box,$toggle))
}
$open = New-Object Windows.Forms.Button
$open.SetBounds(16,193,200,36)
$open.Text = 'Open storefront'
$open.Add_Click({ Start-Process -FilePath $previewUrl })
$admin = New-Object Windows.Forms.Button
$admin.SetBounds(230,193,200,36)
$admin.Text = 'Open admin'
$admin.Add_Click({ Start-Process -FilePath "${previewUrl}admin" })
$fallback = New-Object Windows.Forms.Button
$fallback.SetBounds(16,237,414,40)
$fallback.Text = 'Connection timed out? Open both via another Netlify location'
$fallback.Enabled = [bool]$browser
$fallback.Add_Click({
  $browserName = [System.IO.Path]::GetFileNameWithoutExtension($browser)
  $arguments = Get-PreviewBrowserArguments (Join-Path $directory "preview-$browserName")
  Start-Process -FilePath $browser -ArgumentList $arguments
})
$window.Controls.AddRange(@($open,$admin,$fallback))
if ($CheckOnly) {
  $fields = @($window.Controls | Where-Object { $_ -is [Windows.Forms.TextBox] })
  if ($fields.Count -ne 2 -or $fields[0].Text -eq $fields[1].Text -or !$browser) { throw 'Private handoff unavailable' }
  foreach ($field in $fields) {
    if (!$field.UseSystemPasswordChar -or $field.Text.Length -lt 32) { throw 'Password field check failed' }
  }
  $toggle.Checked = $true
  if ($box.UseSystemPasswordChar) { throw 'Show control failed' }
  & $hidePasswords
  if (!$box.UseSystemPasswordChar -or $toggle.Checked) { throw 'Hide control failed' }
  Write-Output 'Both protected fields, masking controls and the installed browser passed.'
} else {
  [void]$window.ShowDialog()
}
$window.Dispose()

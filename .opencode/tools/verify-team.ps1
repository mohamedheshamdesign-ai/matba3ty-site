$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
if ((Get-Location).Path -ne $root) { throw 'Run from the project root.' }
$scope = 'location%5Bdirectory%5D=' + [uri]::EscapeDataString($root)

function Get-TeamRegistry([string]$name) {
    $response = opencode api get "/api/${name}?$scope" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $response.location.directory -ne $root) { throw "Wrong location or failed registry lookup for $name" }
    return $response.data
}
function Confirm-TeamRule($profile, [string]$action, [string]$target, [string]$expected) {
    $rules = @($profile.permissions | Where-Object { $action -like $_.action -and $target -like $_.resource })
    if (!$rules.Count -or $rules[-1].effect -ne $expected) { throw "Unexpected rule for $($profile.id) $action $target" }
}

$config = opencode api get "/api/config?$scope" | ConvertFrom-Json
if (($config.info.default_agent | Where-Object { $_ } | Select-Object -Last 1) -ne 'matba3ty') { throw 'Wrong default agent' }
$agents = Get-TeamRegistry agent
$primary = $agents | Where-Object id -eq 'matba3ty'
if ($primary.mode -ne 'primary' -or $primary.hidden) { throw 'Missing primary agent' }
$team = 'product','ux','creative','design','print','commerce','commercial','cro','frontend','backend','mobile','qa','security'
foreach ($role in $team) {
    $id = "mb-$role"
    $profile = $agents | Where-Object id -eq $id
    if ($profile.mode -ne 'subagent' -or $profile.hidden -or $profile.model) { throw "Check $id and its session model inheritance" }
    Confirm-TeamRule $primary subagent $id allow
    Confirm-TeamRule $profile shell 'git status' deny
    Confirm-TeamRule $profile subagent mb-qa deny
    Confirm-TeamRule $profile edit 'opencode.json' deny
    Confirm-TeamRule $profile read '.env.local' deny
    Confirm-TeamRule $profile external_directory '*' deny
    Confirm-TeamRule $profile skill mb-discovery allow
    Confirm-TeamRule $profile figma_use_figma '*' deny
    if ($role -notin 'frontend','backend','mobile') { Confirm-TeamRule $profile edit 'src/components/store.tsx' deny }
}
Confirm-TeamRule $primary subagent general deny
Confirm-TeamRule $primary figma_use_figma '*' deny
Confirm-TeamRule $primary figma_get_screenshot '*' allow
Confirm-TeamRule $primary read '.env.local' deny
Confirm-TeamRule $primary shell 'git push origin release/prelaunch' allow
Confirm-TeamRule $primary shell 'git push origin release/prelaunch --force' deny
foreach ($example in 'npm.cmd run build','npm.cmd run check','next build') { Confirm-TeamRule $primary shell $example allow }
Write-Output 'Default primary and 13 specialists passed role and permission checks.'

$commands = Get-TeamRegistry command
foreach ($command in 'audit','design','ux','research','commercial','implement','visual-qa','release-check') {
    $text = (Get-Content -Raw -Encoding UTF8 -LiteralPath ".opencode/workflows/$command.md").Trim()
    $binding = $config.info.commands.$command | Where-Object { $_ } | Select-Object -Last 1
    $registered = @($commands | Where-Object name -eq $command)
    if ($registered.Count -ne 1 -or $registered[0].description -cne $binding.description -or
        $binding.agent -cne 'matba3ty' -or $binding.model -or $binding.subagent -or
        !$binding.template -or $binding.template.Trim() -cne $text -or
        !$text.Contains('$ARGUMENTS') -or $text.Contains('!`')) { throw "Check command $command" }
}
$skills = Get-TeamRegistry skill
foreach ($name in 'mb-discovery','mb-art-direction','mb-browser','mb-prepress','mb-quoting','mb-next-store','mb-pwa','mb-data-integrity','performance','core-web-vitals','mb-business-domain','mb-admin-workflows','mb-storefront-publishing','mb-search-content','mb-operating-manual','mb-release') {
    $skill = $skills | Where-Object id -eq $name
    $file = (Resolve-Path ".opencode/skills/$name/SKILL.md").Path
    if ($skill.path -ne $file -or !$skill.description -or $skill.content.Length -lt 500) { throw "Check skill $name" }
}
Write-Output "Eight resolved command bindings and sixteen skill bodies passed discovery checks among $($skills.Count) skills. Activation is checked separately."
$models = Get-TeamRegistry model
$qwen = $models | Where-Object { $_.providerID -eq 'local-qwen' -and $_.id -eq 'qwen3-coder' }
if (!$qwen.enabled -or !$qwen.capabilities.tools -or 'image' -in $qwen.capabilities.input) { throw 'Check local coding profile' }
$selected = Get-TeamRegistry 'model/default'
$model = $models | Where-Object { $_.id -eq $selected.id -and $_.providerID -eq $selected.providerID }
if (!$model.enabled -or !$model.capabilities.tools) { throw 'Check default model' }
Write-Output "Default model $($model.providerID)/$($model.id). Image input available = $('image' -in $model.capabilities.input)."
try {
    $listing = Invoke-RestMethod -Uri 'http://127.0.0.1:8080/v1/models' -MaximumRedirection 0 -TimeoutSec 4
    if ($qwen.modelID -notin $listing.data.id) { throw 'Different model' }
    Write-Output 'Local Qwen model ID matches the running service.'
} catch { Write-Warning 'Qwen is listed but its local server or matching model is unavailable.' }

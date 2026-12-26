[CmdletBinding(SupportsShouldProcess)]
param([string]$Workspace = $env:PINPOINT_WORKSPACE)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Workspace) { $Workspace = $root }
$entry = Join-Path $root 'packages/mcp/dist/index.js'
if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) {
    throw 'Build the MCP server first with pnpm build:mcp from the Pinpoint checkout.'
}
if (-not (Test-Path -LiteralPath $Workspace -PathType Container)) {
    throw "Pinpoint workspace does not exist: $Workspace"
}

$node = (Get-Command node -CommandType Application).Source
$agy = (Get-Command agy -CommandType Application).Source
$workspacePath = (Resolve-Path -LiteralPath $Workspace).ProviderPath
if ($PSCmdlet.ShouldProcess("Antigravity MCP server pinpoint ($workspacePath)", "Add or update")) {
    & $agy mcp add --env "PINPOINT_WORKSPACE=$workspacePath" pinpoint $node $entry
    if ($LASTEXITCODE -ne 0) { throw "agy mcp add failed with exit code $LASTEXITCODE." }
}

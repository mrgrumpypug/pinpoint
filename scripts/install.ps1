[CmdletBinding()]
param([switch]$NoLaunch)

$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    foreach ($tool in 'node', 'cargo') {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
            throw "Install Node.js 24 and stable Rust with Cargo first. Missing $tool."
        }
    }

    $pnpm = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
    $runner = @()
    if (-not $pnpm) {
        $pnpm = Get-Command npx.cmd
        $runner = @('--yes', (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).packageManager)
    }

    function Invoke-PinpointPnpm {
        & $pnpm.Source @runner @args
        if ($LASTEXITCODE -ne 0) { throw "pnpm failed with exit code $LASTEXITCODE." }
    }

    Invoke-PinpointPnpm install --frozen-lockfile
    Invoke-PinpointPnpm build:mcp
    if (-not $NoLaunch) { Invoke-PinpointPnpm playground }
} finally {
    Pop-Location
}

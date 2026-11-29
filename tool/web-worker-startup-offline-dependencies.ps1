$ErrorActionPreference='Stop'
foreach ($item in @(@('mcp-server','e30c51401a2aeb274ae081af8f5c9abf4f1640f183c0d2a4f8a8ea12ba180d2b'),@('playwright-worker','645befc558c4b661e82c037cab42ea8ceb8605ee10e5e9427ef55585590e72b3'))) {
    $root=Join-Path (Split-Path -Parent $PSScriptRoot) $item[0]
    if ((Get-FileHash (Join-Path $root 'package-lock.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $item[1]) { throw 'LOCKFILE_DRIFT' }
    if (Test-Path (Join-Path $root 'node_modules')) { throw "DEPENDENCY_TREE_ALREADY_EXISTS $root" }
    Push-Location $root
    try {
        & /usr/bin/npm ci --offline --ignore-scripts --no-bin-links --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "OFFLINE_CACHE_INSTALL_FAILED $root" }
    } finally { Pop-Location }
    if ((Get-FileHash (Join-Path $root 'package-lock.json') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $item[1]) { throw 'LOCKFILE_DRIFT_AFTER_INSTALL' }
}
Write-Output 'BROWSING_SUCCESSOR_LOCAL_OFFLINE_DEPENDENCIES_PASS'

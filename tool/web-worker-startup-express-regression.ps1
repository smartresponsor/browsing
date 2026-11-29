param([Parameter(Mandatory=$true)][string]$ConsoleRoot)
$ErrorActionPreference='Stop'
& /usr/bin/node tool/web-worker-startup-express-regression.mjs $ConsoleRoot
if ($LASTEXITCODE -ne 0) { throw 'WORKER_STARTUP_EXPRESS_FAILED' }

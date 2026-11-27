$ErrorActionPreference='Stop'
& /usr/bin/node --check playwright-worker/src/worker.js
if ($LASTEXITCODE -ne 0) { throw 'WORKER_SYNTAX_FAILED' }
& /usr/bin/node tool/web-worker-startup-ingress-regression.mjs
if ($LASTEXITCODE -ne 0) { throw 'WORKER_STARTUP_INGRESS_FAILED' }
& /usr/bin/node tool/web-worker-drain-regression.mjs
if ($LASTEXITCODE -ne 0) { throw 'WORKER_DRAIN_COMPATIBILITY_FAILED' }

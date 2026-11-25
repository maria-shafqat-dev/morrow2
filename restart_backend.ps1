# Restart only Morrow's local FastAPI backend and verify its registered routes.
$ErrorActionPreference = "Stop"
$backend = Join-Path $PSScriptRoot "backend"
$python = Join-Path $backend ".venv\Scripts\python.exe"
$port = 8000

if (-not (Test-Path -LiteralPath $python)) {
    throw "Backend virtual environment not found: $python"
}

# python-dotenv does not override process-level variables. A stale value from
# the terminal that launched an earlier backend could therefore override the
# correct value in backend/.env on every restart. Read the URL settings we need
# explicitly from this checkout before spawning the backend.
$envFile = Join-Path $backend ".env"
if (-not (Test-Path -LiteralPath $envFile)) {
    throw "Backend environment file not found: $envFile"
}
$envValues = @{}
foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^\s*(APP_BASE_URL|API_BASE_URL|FRONTEND_URL|CANVA_REDIRECT_URI|CANVA_SCOPES|LINKEDIN_REDIRECT_URI)\s*=\s*(.*?)\s*$') {
        $envValues[$Matches[1]] = $Matches[2].Trim('"', "'")
    }
}
if (-not $envValues.ContainsKey("APP_BASE_URL") -or -not $envValues.ContainsKey("API_BASE_URL")) {
    throw "APP_BASE_URL and API_BASE_URL must be set in $envFile"
}
if (-not $envValues.ContainsKey("FRONTEND_URL") -or -not $envValues["FRONTEND_URL"]) {
    $envValues["FRONTEND_URL"] = $envValues["APP_BASE_URL"]
}
foreach ($name in @("APP_BASE_URL", "API_BASE_URL", "FRONTEND_URL", "CANVA_REDIRECT_URI", "CANVA_SCOPES", "LINKEDIN_REDIRECT_URI")) {
    if ($envValues.ContainsKey($name)) { [Environment]::SetEnvironmentVariable($name, $envValues[$name], "Process") }
}

$netstatLines = @(netstat -ano -p TCP | Select-String ":$port\s+.*LISTENING\s+(\d+)\s*$")
$processIds = @($netstatLines | ForEach-Object {
    if ($_.Line -match ":$port\s+.*LISTENING\s+(\d+)\s*$") { [int]$Matches[1] }
} | Sort-Object -Unique)

foreach ($processId in $processIds) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
    if (-not $process -or $process.Name -notin @("python.exe", "pythonw.exe") -or
        $process.CommandLine -notmatch "uvicorn" -or $process.CommandLine -notmatch "main:app") {
        throw "Port $port is used by a process that does not look like Morrow's Uvicorn backend (PID $processId). Stop it manually after confirming what it is."
    }
    Stop-Process -Id $processId -Force
}

$stdout = Join-Path $backend "uvicorn.stdout.log"
$stderr = Join-Path $backend "uvicorn.stderr.log"
$backendProcess = Start-Process -FilePath $python `
    -ArgumentList @("-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "$port", "--no-access-log") `
    -WorkingDirectory $backend `
    -WindowStyle Hidden `
    -RedirectStandardOutput $stdout `
    -RedirectStandardError $stderr `
    -PassThru

$healthy = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 2
        if ($health.status -eq "healthy") { $healthy = $true; break }
    } catch {}
}
if (-not $healthy) {
    if ($backendProcess.HasExited) {
        throw "Morrow backend exited during startup (exit code $($backendProcess.ExitCode)). Check $stderr and $stdout"
    }
    throw "Morrow backend did not become healthy. Check $stderr"
}

$schema = Invoke-RestMethod -Uri "http://127.0.0.1:$port/openapi.json" -TimeoutSec 5
$canvaRoutes = @($schema.paths.PSObject.Properties.Name | Where-Object { $_ -like "/api/canva/*" })
if ($canvaRoutes.Count -lt 4) {
    throw "Backend is healthy, but the Canva routes are missing. Check the backend startup logs."
}
$imageStudioRoutes = @($schema.paths.PSObject.Properties.Name | Where-Object { $_ -like "/api/image-studio/*" })
if ($imageStudioRoutes.Count -lt 4) {
    throw "A backend answered health checks, but this restart did not register Image Studio routes. The expected Morrow process may not own port $port. Check the listener with: netstat -ano | findstr :$port. Startup logs: $stdout and $stderr"
}
$requiredImageLibraryRoutes = @(
    "/api/image-studio/images",
    "/api/image-studio/images/{image_id}/file",
    "/api/image-studio/images/{image_id}"
)
$missingImageLibraryRoutes = @($requiredImageLibraryRoutes | Where-Object { $_ -notin $schema.paths.PSObject.Properties.Name })
if ($missingImageLibraryRoutes.Count -gt 0) {
    throw "Port $port is still serving a Morrow backend without the Image Library routes ($($missingImageLibraryRoutes -join ', ')). Stop the stale process listening on port $port, then rerun this script."
}

# A health check alone can accidentally pass against a stale backend that was
# already listening before this script started. Confirm the live Canva callback
# is using the frontend origin configured for this checkout.
$expectedFrontend = $envValues["FRONTEND_URL"].TrimEnd('/')
$callbackResponse = $null
$callbackLocation = $null
$callbackRequest = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$port/api/canva/callback")
$callbackRequest.Method = "GET"
$callbackRequest.AllowAutoRedirect = $false
$callbackRequest.Timeout = 5000
try {
    $callbackResponse = $callbackRequest.GetResponse()
} catch {
    # HttpWebRequest returns 302 responses as WebException in Windows PowerShell
    # 5.1 when automatic redirects are disabled. Read the header from that
    # response directly (Invoke-WebRequest exposes this inconsistently there).
    if ($_.Exception -is [System.Net.WebException]) {
        $callbackResponse = $_.Exception.Response
    } else {
        throw
    }
}
if ($callbackResponse) {
    $callbackLocation = $callbackResponse.Headers["Location"]
    $callbackResponse.Close()
}
$callbackLocationText = if ($callbackLocation) { $callbackLocation.ToString() } else { "<missing Location header>" }
if (-not $callbackLocationText.StartsWith($expectedFrontend, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Port $port is still serving an old or different backend configuration. Expected Canva callbacks to return to $expectedFrontend; got '$callbackLocationText'. Stop the process listening on port $port, then rerun this script."
}

Write-Host "Morrow backend restarted and healthy at http://127.0.0.1:$port"
Write-Host "Canva routes: $($canvaRoutes -join ', ')"
Write-Host "Image Studio routes: $($imageStudioRoutes -join ', ')"
Write-Host "Logs: $stdout and $stderr"

<#
.SYNOPSIS
  Start (or stop) the Masthishq services on Windows: Qdrant if it runs locally,
  the FastAPI backend and the Vite frontend, each backend/frontend in its own window.

.DESCRIPTION
  Usually run through start_services.bat / stop_services.bat in the project root.

  On each start it:
    1. checks .env (names missing settings, never prints values)
    2. finds Python: $env:MASTHISHQ_PYTHON, else .venv\ or venv\ here, else creates .venv
       (Python 3.12, 3.11 or 3.10); installs requirements.txt when it changed
    3. installs frontend packages when package-lock.json changed
    4. starts Qdrant in Docker when .env points at a local Qdrant that is not running
    5. starts the backend (http://127.0.0.1:7860), waits until it answers
    6. starts the frontend (http://localhost:5173) and opens the browser

  A service that is already running from this checkout is left alone (use -Restart).

.EXAMPLE
  .\scripts\start_services.ps1
  .\scripts\start_services.ps1 -Restart -NoBrowser
  .\scripts\start_services.ps1 -Stop
#>
[CmdletBinding()]
param(
    [switch]$Stop,           # stop the services started from this checkout
    [switch]$Restart,        # stop, then start again
    [switch]$BackendOnly,
    [switch]$FrontendOnly,
    [switch]$Setup,          # reinstall Python and npm packages even if unchanged
    [switch]$NoReload,       # run the backend without auto-reload
    [switch]$NoBrowser,
    [int]$BackendPort = 7860,  # the frontend's dev proxy and apiClient expect 7860
    [int]$FrontendPort = 5173, # apiClient uses the dev proxy only on 5173/5174
    [int]$BackendTimeoutSec = 300
)

# 'Continue': under 'Stop', Windows PowerShell 5.1 turns any stderr line from docker, pip or
# taskkill into a fatal error. Failures are checked explicitly with `$LASTEXITCODE instead.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $Root

# Per-checkout state (window PIDs), so worktrees of this repo don't stop each other's services.
$rootHash = [BitConverter]::ToString(
    [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($Root.ToLowerInvariant()))
).Replace('-', '').Substring(0, 12)
$StateDir = Join-Path $env:TEMP 'masthishq-services'
$StateFile = Join-Path $StateDir "$rootHash.json"
$QdrantContainer = 'masthishq-qdrant'

function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }
function Step($msg) { Write-Host ''; Write-Host "==> $msg" -ForegroundColor Cyan }
function Warn($msg) { Write-Host "  ! $msg" -ForegroundColor Yellow }
function Fail($msg) { Write-Host ''; Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }

# ---------------------------------------------------------------------------- state

function Read-State {
    if (Test-Path -LiteralPath $StateFile) {
        try { return Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json } catch { }
    }
    return [pscustomobject]@{ backend = $null; frontend = $null; qdrantStarted = $false }
}

function Save-State($state) {
    New-Item -ItemType Directory -Force -Path $StateDir | Out-Null
    $state | ConvertTo-Json | Set-Content -LiteralPath $StateFile -Encoding UTF8
}

function Test-Alive($procId) {
    if (-not $procId) { return $false }
    return [bool](Get-Process -Id $procId -ErrorAction SilentlyContinue)
}

# ---------------------------------------------------------------------------- ports and HTTP

function Get-PortOwners([int]$port) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if (-not $conns) { return @() }
    return @($conns | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 0 })
}

function Test-Port([int]$port, [string]$hostName = '127.0.0.1') {
    $client = New-Object Net.Sockets.TcpClient
    try {
        $task = $client.ConnectAsync($hostName, $port)
        return ($task.Wait(700) -and $client.Connected)
    } catch { return $false } finally { $client.Close() }
}

function Test-Http([string]$url) {
    try {
        Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5 | Out-Null
        return $true
    } catch [System.Net.WebException] {
        # Any HTTP answer (even 404) means the server is up.
        return [bool]$_.Exception.Response
    } catch { return $false }
}

function Wait-Until([scriptblock]$ready, [int]$timeoutSec, [string]$what, $procId) {
    $deadline = (Get-Date).AddSeconds($timeoutSec)
    Write-Host "  waiting for $what " -NoNewline
    while ((Get-Date) -lt $deadline) {
        if (& $ready) { Write-Host ' ready' -ForegroundColor Green; return $true }
        if ($procId -and -not (Test-Alive $procId)) {
            Write-Host ' stopped' -ForegroundColor Red
            return $false
        }
        Write-Host '.' -NoNewline
        Start-Sleep -Seconds 2
    }
    Write-Host ' timed out' -ForegroundColor Red
    return $false
}

function Stop-Tree($procId, [string]$label) {
    if (Test-Alive $procId) {
        Say "  stopping $label (PID $procId)"
        & taskkill.exe /PID $procId /T /F 2>&1 | Out-Null
    }
}

# Free a port, but only from Python/Node processes: never kill an unrelated program.
function Clear-Port([int]$port, [string]$label) {
    foreach ($owner in Get-PortOwners $port) {
        $p = Get-Process -Id $owner -ErrorAction SilentlyContinue
        if (-not $p) { continue }
        if ($p.ProcessName -in @('python', 'pythonw', 'node', 'uvicorn')) {
            Stop-Tree $owner "$label on port $port ($($p.ProcessName))"
        } else {
            Fail "Port $port is used by $($p.ProcessName) (PID $owner), not by Masthishq. Close it or choose another port."
        }
    }
}

# ---------------------------------------------------------------------------- stop

function Stop-Services {
    Step 'Stopping Masthishq services'
    $state = Read-State
    if (-not $FrontendOnly) {
        Stop-Tree $state.backend 'backend window'
        Clear-Port $BackendPort 'backend'
        $state.backend = $null
    }
    if (-not $BackendOnly) {
        Stop-Tree $state.frontend 'frontend window'
        Clear-Port $FrontendPort 'frontend'
        $state.frontend = $null
    }
    if (-not $BackendOnly -and -not $FrontendOnly -and $state.qdrantStarted) {
        Say "  stopping Docker container $QdrantContainer"
        & docker stop $QdrantContainer 2>&1 | Out-Null
        $state.qdrantStarted = $false
    }
    Save-State $state
    Say '  done' 'Green'
}

if ($Stop) { Stop-Services; exit 0 }
if ($BackendOnly -and $FrontendOnly) { Fail 'Use -BackendOnly or -FrontendOnly, not both.' }
if ($Restart) { Stop-Services }

Say ''
Say "Masthishq: starting services from $Root" 'White'

# ---------------------------------------------------------------------------- .env

function Read-DotEnv([string]$path) {
    $values = @{}
    foreach ($line in Get-Content -LiteralPath $path) {
        $t = $line.Trim()
        if (-not $t -or $t.StartsWith('#')) { continue }
        $i = $t.IndexOf('=')
        if ($i -lt 1) { continue }
        $key = $t.Substring(0, $i).Trim()
        $val = $t.Substring($i + 1).Trim()
        if ($val.Length -ge 2 -and ($val[0] -eq '"' -or $val[0] -eq "'") -and $val[-1] -eq $val[0]) {
            $val = $val.Substring(1, $val.Length - 2)
        } else {
            $val = ($val -replace '\s+#.*$', '').Trim()
        }
        $values[$key] = $val
    }
    return $values
}

$envFile = Join-Path $Root '.env'
$dotenv = @{}
if (-not $FrontendOnly) {
    Step 'Checking .env'
    if (-not (Test-Path -LiteralPath $envFile)) {
        Fail ".env not found in $Root.`n       Copy .env.example to .env and fill in your keys, then run this again."
    }
    $dotenv = Read-DotEnv $envFile
}

# A real environment variable overrides .env, as in the backend's settings.
function Get-Setting([string]$name, [string]$default = '') {
    $fromEnv = [Environment]::GetEnvironmentVariable($name)
    $v = if ($fromEnv) { $fromEnv } elseif ($dotenv.ContainsKey($name)) { $dotenv[$name] } else { '' }
    if (-not $v -or $v -match '^(your_|<|xxx|changeme)' -or $v -match 'your_.*_here') { return $default }
    return $v
}

if (-not $FrontendOnly) {
    if (-not (Get-Setting 'MONGO_URI')) { Warn 'MONGO_URI is not set: sign-in, quizzes and tasks will not work.' }
    if (-not (Get-Setting 'SECRET_KEY')) { Warn 'SECRET_KEY is not set: everyone is signed out whenever the backend restarts.' }
    if (-not (Get-Setting 'GROQ_API_KEY')) { Warn 'GROQ_API_KEY is not set: the companion chat will not answer.' }
    Say '  .env found'
}

# ---------------------------------------------------------------------------- Python

function Get-PyVersion([string]$exe, [string[]]$pre = @()) {
    try {
        $v = & $exe @pre -c "import sys; print('%d.%d' % sys.version_info[:2])" 2>$null
        if ($LASTEXITCODE -eq 0) { return "$v".Trim() }
    } catch { }
    return $null
}

function Get-FileSha([string]$path) { (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash }

$Python = $null
if (-not $FrontendOnly) {
    Step 'Python environment'
    $candidates = @()
    if ($env:MASTHISHQ_PYTHON) { $candidates += $env:MASTHISHQ_PYTHON }
    $candidates += (Join-Path $Root '.venv\Scripts\python.exe'), (Join-Path $Root 'venv\Scripts\python.exe')
    foreach ($c in $candidates) { if (Test-Path -LiteralPath $c) { $Python = (Resolve-Path -LiteralPath $c).Path; break } }

    if (-not $Python) {
        # TensorFlow (face recognition) needs Python 3.10 to 3.12.
        $base = $null
        foreach ($ver in '3.12', '3.11', '3.10') {
            if ((Get-Command py -ErrorAction SilentlyContinue) -and (Get-PyVersion 'py' @("-$ver")) -eq $ver) {
                $base = @('py', "-$ver"); break
            }
        }
        if (-not $base -and (Get-Command python -ErrorAction SilentlyContinue)) {
            if ((Get-PyVersion 'python') -in @('3.10', '3.11', '3.12')) { $base = @('python') }
        }
        if (-not $base) { Fail 'Python 3.10, 3.11 or 3.12 is needed (python.org installer). TensorFlow does not support newer versions yet.' }
        Say "  creating .venv with $($base -join ' ')"
        $exe = $base[0]; $pre = @($base | Select-Object -Skip 1)
        & $exe @pre -m venv (Join-Path $Root '.venv')
        if ($LASTEXITCODE -ne 0) { Fail 'Could not create .venv.' }
        $Python = Join-Path $Root '.venv\Scripts\python.exe'
        $Setup = $true
    }
    $pyVer = Get-PyVersion $Python
    if (-not $pyVer) { Fail "Python at $Python does not run." }
    Say "  using $Python (Python $pyVer)"

    # Install requirements only into a virtual environment, and only when requirements.txt changed.
    $prefix = (& $Python -c "import sys; print(sys.prefix if sys.prefix != sys.base_prefix else '')").Trim()
    $reqFile = Join-Path $Root 'requirements.txt'
    $ownVenv = $prefix -and ([IO.Path]::GetFullPath($prefix) + '\').StartsWith($Root + '\', [StringComparison]::OrdinalIgnoreCase)
    if (-not $prefix) {
        Warn 'This Python is not a virtual environment, so packages are not installed automatically.'
    } elseif (-not $ownVenv -and -not $Setup) {
        Say "  environment is outside this checkout: packages not checked (add -Setup to install requirements.txt into it)"
    } else {
        $stamp = Join-Path $prefix '.masthishq-requirements.sha256'
        $want = Get-FileSha $reqFile
        $have = if (Test-Path -LiteralPath $stamp) { (Get-Content -LiteralPath $stamp -Raw).Trim() } else { '' }
        if ($Setup -or $want -ne $have) {
            Say '  installing Python packages (the first time this downloads TensorFlow and PyTorch: several GB, can take 10+ minutes)'
            & $Python -m pip install --disable-pip-version-check -q --upgrade pip
            & $Python -m pip install --disable-pip-version-check -r $reqFile
            if ($LASTEXITCODE -ne 0) { Fail 'pip install -r requirements.txt failed (see above).' }
            Set-Content -LiteralPath $stamp -Value $want -Encoding ASCII
        } else {
            Say '  Python packages up to date'
        }
    }

    # Folders the backend writes to (same list as the Dockerfile).
    foreach ($d in 'photo\enrolled', 'audio\enrolled', 'temp_uploads', 'static\uploads\reminders', 'data') {
        New-Item -ItemType Directory -Force -Path (Join-Path $Root $d) | Out-Null
    }
}

# ---------------------------------------------------------------------------- frontend packages

$Frontend = Join-Path $Root 'frontend'
if (-not $BackendOnly) {
    Step 'Frontend packages'
    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { Fail 'Node.js 18+ (with npm) is needed: https://nodejs.org' }
    $lock = Join-Path $Frontend 'package-lock.json'
    $stamp = Join-Path $Frontend 'node_modules\.masthishq-lock.sha256'
    $want = if (Test-Path -LiteralPath $lock) { Get-FileSha $lock } else { Get-FileSha (Join-Path $Frontend 'package.json') }
    $have = if (Test-Path -LiteralPath $stamp) { (Get-Content -LiteralPath $stamp -Raw).Trim() } else { '' }
    if ($Setup -or $want -ne $have -or -not (Test-Path -LiteralPath (Join-Path $Frontend 'node_modules'))) {
        Say '  installing npm packages'
        Push-Location -LiteralPath $Frontend
        try {
            # npm.cmd, not npm: the npm.ps1 shim re-parses the raw command line and garbles it here.
            if (Test-Path -LiteralPath $lock) { & npm.cmd ci --no-audit --no-fund } else { & npm.cmd install --no-audit --no-fund }
            if ($LASTEXITCODE -ne 0) { Fail 'npm install failed (see above).' }
        } finally { Pop-Location }
        Set-Content -LiteralPath $stamp -Value $want -Encoding ASCII
    } else {
        Say '  npm packages up to date'
    }
}

# ---------------------------------------------------------------------------- Qdrant

$state = Read-State
if (-not $FrontendOnly) {
    Step 'Qdrant (vector database)'
    $mode = Get-Setting 'QDRANT_MODE' 'server'
    $qHost = $null; $qPort = 6333
    if ($mode -eq 'local') {
        Say "  embedded mode (files in $(Get-Setting 'QDRANT_PATH' 'qdrant_storage')), nothing to start"
    } elseif (Get-Setting 'QDRANT_URL') {
        $u = [Uri](Get-Setting 'QDRANT_URL')
        if ($u.Host -in @('localhost', '127.0.0.1', '::1')) { $qHost = '127.0.0.1'; $qPort = if ($u.Port -gt 0) { $u.Port } else { 6333 } }
        else { Say "  using remote Qdrant at $($u.Host)" }
    } else {
        $h = Get-Setting 'QDRANT_HOST' 'localhost'
        $qPort = [int](Get-Setting 'QDRANT_PORT' '6333')
        if ($h -in @('localhost', '127.0.0.1')) { $qHost = '127.0.0.1' } else { Say "  using Qdrant server at ${h}:$qPort" }
    }

    if ($qHost) {
        if (Test-Port $qPort) {
            Say "  local Qdrant already running on port $qPort"
        } elseif (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
            Warn "No Qdrant on port $qPort and Docker is not installed. Install Docker, or set QDRANT_MODE=local in .env."
        } else {
            & docker info 2>&1 | Out-Null
            if ($LASTEXITCODE -ne 0) {
                Warn "No Qdrant on port $qPort and Docker Desktop is not running. Start Docker Desktop, or set QDRANT_MODE=local in .env."
            } else {
                $exists = (& docker ps -a --filter "name=^/$QdrantContainer$" --format '{{.Names}}') -eq $QdrantContainer
                if ($exists) {
                    Say "  starting Docker container $QdrantContainer"
                    & docker start $QdrantContainer | Out-Null
                } else {
                    Say "  creating Docker container $QdrantContainer (data kept in Docker volume $QdrantContainer)"
                    & docker run -d --name $QdrantContainer -p "${qPort}:6333" -v "${QdrantContainer}:/qdrant/storage" qdrant/qdrant | Out-Null
                }
                if ($LASTEXITCODE -ne 0) { Warn 'Could not start Qdrant in Docker (see above).' }
                elseif (Wait-Until { Test-Port $qPort } 60 'Qdrant' $null) { $state.qdrantStarted = $true; Save-State $state }
            }
        }
    }
}

# ---------------------------------------------------------------------------- windows

function Start-ServiceWindow([string]$title, [string]$workDir, [hashtable]$vars, [string]$command) {
    $q = { param($s) "'" + ($s -replace "'", "''") + "'" }
    $lines = @("`$Host.UI.RawUI.WindowTitle = $(& $q $title)", "Set-Location -LiteralPath $(& $q $workDir)")
    foreach ($k in $vars.Keys) { $lines += "`$env:$k = $(& $q $vars[$k])" }
    $lines += "Write-Host $(& $q "$title  -  close this window or run stop_services.bat to stop") -ForegroundColor Cyan"
    $lines += $command
    $lines += "Write-Host ''; Write-Host ('Stopped (exit code ' + `$LASTEXITCODE + ').') -ForegroundColor Yellow; Read-Host 'Press Enter to close'"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes(($lines -join "`n")))
    $p = Start-Process powershell.exe -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encoded) -PassThru
    return $p.Id
}

function Resolve-Running([string]$name, $procId, [int]$port) {
    if (Test-Alive $procId) { return $true }
    if ((Get-PortOwners $port).Count -gt 0) {
        $owners = (Get-PortOwners $port | ForEach-Object { (Get-Process -Id $_ -ErrorAction SilentlyContinue).ProcessName }) -join ', '
        Fail "Port $port is already in use ($owners), but not by a $name started here. Run start_services.bat -Restart to replace it, or stop it yourself."
    }
    return $false
}

$backendUrl = "http://127.0.0.1:$BackendPort"
$frontendUrl = "http://localhost:$FrontendPort"

if (-not $FrontendOnly) {
    Step 'Backend (FastAPI)'
    if (Resolve-Running 'backend' $state.backend $BackendPort) {
        Say "  already running (window PID $($state.backend)) at $backendUrl"
    } else {
        $reload = if ($NoReload) { '' } else { ' --reload --reload-dir app' }
        $pyQ = "'" + ($Python -replace "'", "''") + "'"
        $state.backend = Start-ServiceWindow "Masthishq backend :$BackendPort" $Root `
            @{ PYTHONUNBUFFERED = '1'; PYTHONUTF8 = '1'; PYTHONIOENCODING = 'utf-8' } `
            "& $pyQ -m uvicorn app.main:app --host 127.0.0.1 --port $BackendPort$reload"
        Save-State $state
        Say "  started in a new window (PID $($state.backend)); the first start loads the AI models and can take a few minutes"
        if (-not (Wait-Until { Test-Http "$backendUrl/" } $BackendTimeoutSec 'the backend' $state.backend)) {
            Fail 'The backend did not come up. Read the error in its window.'
        }
    }
}

if (-not $BackendOnly) {
    Step 'Frontend (Vite)'
    if (Resolve-Running 'frontend' $state.frontend $FrontendPort) {
        Say "  already running (window PID $($state.frontend)) at $frontendUrl"
    } else {
        $state.frontend = Start-ServiceWindow "Masthishq frontend :$FrontendPort" $Frontend `
            @{ BACKEND_URL = $backendUrl } `
            "& '.\node_modules\.bin\vite.cmd' --port $FrontendPort --strictPort"
        Save-State $state
        Say "  started in a new window (PID $($state.frontend))"
        if (-not (Wait-Until { Test-Port $FrontendPort } 90 'the frontend' $state.frontend)) {
            Fail 'The frontend did not come up. Read the error in its window.'
        }
    }
}

Step 'Running'
if (-not $FrontendOnly) { Say "  backend   $backendUrl      (API docs: $backendUrl/docs)" 'Green' }
if (-not $BackendOnly) { Say "  frontend  $frontendUrl" 'Green' }
Say '  stop with: stop_services.bat'
if (-not $BackendOnly -and -not $NoBrowser) { Start-Process $frontendUrl }
exit 0

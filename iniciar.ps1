<#
.SYNOPSIS
  Levanta Velvet Wallet completo con un solo comando: los dos bancos simulados
  (Banco Simulado SFA en 8001 y Banco Austral en 8002), el backend (8000) y la
  app en el navegador (8081).

.DESCRIPTION
  Hace, en orden:
    1. Cierra lo que haya quedado corriendo en los puertos 8000, 8001, 8002 y 8081
       (un simulador o backend viejo de otra carpeta es la causa típica de
       errores raros, como un 404 en /panel).
    2. Prepara el entorno de Python en .venv (solo la primera vez, o si
       cambiaron los requirements) y las dependencias de la app (npm).
    3. Levanta los servicios con PM2 (ver ecosystem.config.js): si uno se cae,
       PM2 lo vuelve a levantar solo, y los registros quedan en logs\.
       Sin PM2 instalado (npm install -g pm2), abre una ventana por servicio
       como antes. Después espera a que respondan y avisa.

  Uso (desde la carpeta del proyecto):
      .\iniciar.cmd                 todo
      .\iniciar.cmd -SinApp         solo simulador y backend
      .\iniciar.cmd -Detener        cierra todo
      .\iniciar.cmd -Red            accesible desde el celular, en la misma red Wi-Fi
      .\iniciar.cmd -Ventanas       una ventana por servicio, sin PM2 (con --reload)
      .\iniciar.cmd -Python C:\ruta\python.exe   usa ese Python

  Con PM2:  pm2 status  (estado)  ·  pm2 logs velvet-backend  (registros)

  El backend necesita backend\.env (credenciales de Neon y Atlas). Git no lo
  sube: si falta, el script lo dice.
#>
[CmdletBinding()]
param(
    [switch]$SinApp,
    [switch]$Detener,
    [switch]$Red,
    [switch]$Ventanas,
    [string]$Python = ""
)

$ErrorActionPreference = "Stop"
$Raiz = $PSScriptRoot
$Ecosistema = Join-Path $Raiz "ecosystem.config.js"
# PM2 si está instalado, salvo que se pidan ventanas a mano.
$UsarPm2 = (-not $Ventanas) -and [bool](Get-Command pm2 -ErrorAction SilentlyContinue)
$Puertos = @{ 8001 = "simulador"; 8002 = "Banco Austral"; 8000 = "backend"; 8081 = "app" }

function Paso($texto)  { Write-Host ""; Write-Host "==> $texto" -ForegroundColor Cyan }
function Ok($texto)    { Write-Host "    $texto" -ForegroundColor Green }
function Aviso($texto) { Write-Host "    $texto" -ForegroundColor Yellow }
function Falla($texto) { Write-Host ""; Write-Host "ERROR: $texto" -ForegroundColor Red; exit 1 }

function Detener-Puertos {
    foreach ($puerto in $Puertos.Keys) {
        $conexiones = Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue
        foreach ($pid_ in ($conexiones | Select-Object -ExpandProperty OwningProcess -Unique)) {
            if ($pid_ -and $pid_ -ne 0) {
                $proc = Get-Process -Id $pid_ -ErrorAction SilentlyContinue
                if ($proc) {
                    Aviso ("Cerrando {0} en el puerto {1} ({2}, PID {3})" -f $Puertos[$puerto], $puerto, $proc.ProcessName, $pid_)
                    # Con todo su árbol: uvicorn --reload deja un worker hijo
                    # que hereda el puerto y, si sobrevive, sigue atendiendo
                    # con el código y el .env viejos.
                    & taskkill /PID $pid_ /T /F *> $null
                }
            }
        }
    }
    # Workers que quedaron huérfanos de cierres anteriores (su padre ya no existe).
    $todos = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue
    $vivos = @{}; $todos | ForEach-Object { $vivos[[int]$_.ProcessId] = $true }
    $todos | Where-Object {
        $_.Name -eq "python.exe" -and $_.CommandLine -match "multiprocessing.spawn" -and -not $vivos[[int]$_.ParentProcessId]
    } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Esperar-Servicio($nombre, $url, $segundos) {
    $limite = (Get-Date).AddSeconds($segundos)
    while ((Get-Date) -lt $limite) {
        try {
            $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
            if ($r.StatusCode -eq 200) { Ok "$nombre listo ($url)"; return $true }
        } catch { }
        Start-Sleep -Milliseconds 700
    }
    if ($UsarPm2) { Aviso "$nombre no respondió en $segundos s. Mira el error con:  pm2 logs" }
    else { Aviso "$nombre no respondió en $segundos s. Revisa su ventana para ver el error." }
    return $false
}

# Saca de PM2 los servicios de Velvet (si había). Primero esto y después liberar
# los puertos: si se matara el proceso con PM2 vivo, PM2 lo volvería a levantar.
function Detener-Pm2 {
    if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) { return }
    $previo = $ErrorActionPreference
    $ErrorActionPreference = "Continue"   # PM2 escribe avisos en stderr; no son errores
    & pm2 delete $Ecosistema *> $null
    $ErrorActionPreference = $previo
}

function Abrir-Ventana($titulo, $carpeta, $comando) {
    $script = "`$Host.UI.RawUI.WindowTitle = '$titulo'; Set-Location '$carpeta'; $comando"
    Start-Process powershell -ArgumentList @("-NoExit", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", $script) | Out-Null
}

# ─────────────────────────────────────────────────────────────────────────────
Paso "Cerrando lo que estaba corriendo"
Detener-Pm2
Detener-Puertos
if ($Detener) { Ok "Listo: todo cerrado."; exit 0 }

# ── Python ──────────────────────────────────────────────────────────────────
Paso "Entorno de Python"
$Venv = Join-Path $Raiz ".venv"
$Py = Join-Path $Venv "Scripts\python.exe"
if ($Python) {
    if (-not (Test-Path $Python)) { Falla "No existe $Python" }
    $Py = $Python
    Ok "Usando $Py"
} elseif (-not (Test-Path $Py)) {
    $base = $null
    foreach ($candidato in @("py", "python")) {
        if (Get-Command $candidato -ErrorAction SilentlyContinue) { $base = $candidato; break }
    }
    if (-not $base) { Falla "No encontré Python. Instálalo (3.12 o 3.13) o usa -Python C:\ruta\python.exe" }
    Aviso "Creando .venv (solo la primera vez)..."
    if ($base -eq "py") { & py -3 -m venv $Venv } else { & python -m venv $Venv }
    if (-not (Test-Path $Py)) { Falla "No se pudo crear .venv. Prueba con -Python apuntando a un python.exe que funcione." }
    Ok "Creado .venv"
} else {
    Ok "Usando .venv"
}

# Instala solo si cambiaron los requirements (se guarda su huella).
$Reqs = @((Join-Path $Raiz "backend\requirements.txt"), (Join-Path $Raiz "simulador\requirements.txt"))
$Huella = ($Reqs | ForEach-Object { (Get-FileHash $_ -Algorithm SHA256).Hash }) -join ""
$HuellaPy = (& $Py -c "import sys; print(sys.executable)")
$Huella = "$Huella|$HuellaPy"
$Marca = Join-Path $Raiz ".venv-requirements.txt"
$Previa = ""
if (Test-Path $Marca) { $Previa = [string](Get-Content $Marca -Raw) }
if ($Previa.Trim() -ne $Huella) {
    Aviso "Instalando dependencias de Python (tarda la primera vez)..."
    & $Py -m pip install --disable-pip-version-check -q -r $Reqs[0] -r $Reqs[1]
    if ($LASTEXITCODE -ne 0) { Falla "pip no pudo instalar las dependencias (mira el mensaje de arriba)." }
    Set-Content -Path $Marca -Value $Huella -Encoding ASCII
    Ok "Dependencias instaladas"
} else {
    Ok "Dependencias al día"
}

# ── .env del backend ────────────────────────────────────────────────────────
$Env_ = Join-Path $Raiz "backend\.env"
if (-not (Test-Path $Env_)) {
    $Vecino = Join-Path (Split-Path $Raiz -Parent) "VelvetWallet\backend\.env"
    if (Test-Path $Vecino) {
        Copy-Item $Vecino $Env_
        Ok "Copié backend\.env desde $Vecino"
    } else {
        Falla "Falta backend\.env (credenciales de Neon y Atlas). Cópialo desde backend\.env.example y complétalo."
    }
}

# ── Bases de datos (Docker) ─────────────────────────────────────────────────
# Postgres y Mongo corren en Docker (BD\docker-compose.yml). Sin ellas el
# backend levanta pero no puede iniciar sesión ni guardar nada.
Paso "Bases de datos (Docker)"
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Aviso "No encontré Docker. Instala Docker Desktop o levanta Postgres y Mongo por tu cuenta."
} else {
    # Docker escribe en stderr cuando el motor está apagado; no es un error del script.
    $ErrorActionPreference = "Continue"
    & docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        $Desktop = @(
            (Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\Docker Desktop.exe"),
            "C:\Program Files\Docker\Docker\Docker Desktop.exe"
        ) | Where-Object { Test-Path $_ } | Select-Object -First 1
        if ($Desktop) {
            Aviso "Abriendo Docker Desktop (tarda un poco)..."
            Start-Process $Desktop | Out-Null
            $limite = (Get-Date).AddSeconds(120)
            do { Start-Sleep -Seconds 3; & docker info *> $null } while ($LASTEXITCODE -ne 0 -and (Get-Date) -lt $limite)
        }
    }
    if ($LASTEXITCODE -ne 0) {
        Aviso "Docker no responde. Abre Docker Desktop a mano y vuelve a correr el script."
    } else {
        Push-Location (Join-Path $Raiz "BD")
        & docker compose up -d postgres mongo 2>&1 | Out-Null
        $codigo = $LASTEXITCODE
        Pop-Location
        if ($codigo -eq 0) { Ok "Postgres (5432) y Mongo (27017) arriba" }
        else { Aviso "docker compose falló. Prueba a mano en BD\:  docker compose up -d" }
    }
    $ErrorActionPreference = "Stop"
}

# ── Modo red: abrir la app desde el celular ─────────────────────────────────
# Sin -Red todo escucha solo en este PC (127.0.0.1). Con -Red escucha en la
# red, y las direcciones que abre el NAVEGADOR DEL CELULAR (la página del banco
# y la vuelta desde el banco) llevan la IP del PC: "localhost" en el celular
# es el propio celular. Las llamadas entre servidores siguen por localhost.
$Escucha = "127.0.0.1"
$EnvSim = ""
$EnvApi = ""
$Ip = $null
if ($Red) {
    Paso "Modo red"
    # La IP de la interfaz que tiene salida (puerta de enlace): la del Wi-Fi o
    # el cable, no la de Docker/WSL ni la de un adaptador virtual.
    $Ip = Get-NetIPConfiguration |
        Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } |
        ForEach-Object { $_.IPv4Address.IPAddress } |
        Select-Object -First 1
    if (-not $Ip) { Falla "No encontré una red con salida. Conéctate al Wi-Fi (o al punto de acceso del celular) y vuelve a intentar." }
    Ok "IP de este PC en la red: $Ip"

    $Perfil = (Get-NetConnectionProfile | Where-Object { $_.IPv4Connectivity -ne "Disconnected" } | Select-Object -First 1).NetworkCategory
    if ($Perfil -eq "Public") {
        Aviso "La red está marcada como PÚBLICA: Windows bloquea las conexiones de otros equipos."
        Aviso "Cámbiala a Privada (Configuración > Red e Internet > tu red > Tipo de perfil)."
    }
    if (-not (Get-NetFirewallRule -DisplayName "Velvet Wallet (demo)" -ErrorAction SilentlyContinue)) {
        Aviso "Falta la regla del firewall. Una sola vez, en PowerShell como administrador:"
        Aviso "    .\abrir_firewall.ps1"
    }

    $Escucha = "0.0.0.0"
    $Retorno = "http://${Ip}:8000/api/conexiones/retorno"
    # El banco solo devuelve al usuario a direcciones inscritas: la de siempre y la de la red.
    $EnvSim = "`$env:SFA_REDIRECT_URIS = 'http://localhost:8000/api/conexiones/retorno,$Retorno'; "
    $EnvApi = ("`$env:SFA_AUTORIZAR_URL = 'http://${Ip}:8001/autorizar'; " +
               "`$env:SFA_AUSTRAL_URL = 'http://${Ip}:8002'; " +
               "`$env:SFA_REDIRECT_URI = '$Retorno'; " +
               "`$env:VELVET_RETORNOS_PERMITIDOS = 'http://localhost:8081,http://${Ip}:8081,velvetwallet://,exp://'; " +
               "`$env:VELVET_RETORNO = 'http://${Ip}:8081/'; ")
    # Lo mismo para PM2, que toma estas variables del proceso al arrancar.
    $env:SFA_REDIRECT_URIS = "http://localhost:8000/api/conexiones/retorno,$Retorno"
    $env:SFA_AUTORIZAR_URL = "http://${Ip}:8001/autorizar"
    $env:SFA_AUSTRAL_URL = "http://${Ip}:8002"
    $env:SFA_REDIRECT_URI = $Retorno
    $env:VELVET_RETORNOS_PERMITIDOS = "http://localhost:8081,http://${Ip}:8081,velvetwallet://,exp://"
    $env:VELVET_RETORNO = "http://${Ip}:8081/"
}

# ── Dependencias de la app (npm) ────────────────────────────────────────────
$Movil = Join-Path $Raiz "movil"
$HayNpm = [bool](Get-Command npm -ErrorAction SilentlyContinue)
if (-not $SinApp) {
    if (-not $HayNpm) {
        Aviso "No encontré npm (Node.js). Instálalo para abrir la app; simulador y backend sí se levantan."
    } else {
        $Lock = Join-Path $Movil "package-lock.json"
        $Modulos = Join-Path $Movil "node_modules"
        $MarcaNpm = Join-Path $Modulos ".velvet-lock"
        $HuellaNpm = (Get-FileHash $Lock -Algorithm SHA256).Hash
        $PreviaNpm = ""
        if (Test-Path $MarcaNpm) { $PreviaNpm = ([string](Get-Content $MarcaNpm -Raw)).Trim() }
        if (-not (Test-Path $Modulos) -or $PreviaNpm -ne $HuellaNpm) {
            Paso "Dependencias de la app"
            Aviso "Instalando dependencias de la app (npm install)..."
            Push-Location $Movil
            & npm install --no-audit --no-fund
            $codigo = $LASTEXITCODE
            Pop-Location
            if ($codigo -ne 0) { Falla "npm install falló (mira el mensaje de arriba)." }
            Set-Content -Path $MarcaNpm -Value $HuellaNpm -Encoding ASCII
        }
    }
}
$ConApp = (-not $SinApp) -and $HayNpm

# ── Servicios con PM2 ───────────────────────────────────────────────────────
# Los cuatro de una vez. Si uno se cae, PM2 lo vuelve a levantar solo (con
# pausa y tope, ver ecosystem.config.js). Los registros quedan en logs\.
if ($UsarPm2) {
    Paso "Levantando los servicios con PM2"
    $env:VELVET_PY = $Py
    $env:VELVET_ESCUCHA = $Escucha
    $env:VELVET_SIN_APP = if ($ConApp) { "0" } else { "1" }
    New-Item -ItemType Directory -Force -Path (Join-Path $Raiz "logs") | Out-Null
    $ErrorActionPreference = "Continue"   # PM2 escribe avisos en stderr; no son errores
    & pm2 start $Ecosistema *> $null
    $codigo = $LASTEXITCODE
    $ErrorActionPreference = "Stop"
    if ($codigo -ne 0) { Falla "PM2 no pudo levantar los servicios. Prueba:  pm2 logs   o usa  .\iniciar.cmd -Ventanas" }
    Ok "PM2 lanzó los servicios; esperando que respondan..."
    $okSim = Esperar-Servicio "Simulador" "http://localhost:8001/health" 40
    $null = Esperar-Servicio "Banco Austral" "http://localhost:8002/health" 40
    $okApi = Esperar-Servicio "Backend" "http://localhost:8000/health" 60
    if ($ConApp) { $null = Esperar-Servicio "App" "http://localhost:8081" 120 }
} else {
if ($Ventanas) { Aviso "Modo ventanas: una ventana por servicio, sin PM2." }
else { Aviso "PM2 no está instalado (npm install -g pm2): uso una ventana por servicio." }

# ── Simulador y backend ─────────────────────────────────────────────────────
Paso "Levantando el simulador del banco (8001)"
Abrir-Ventana "Velvet - Simulador :8001" (Join-Path $Raiz "simulador") "$EnvSim& '$Py' -m uvicorn app.main:app --host $Escucha --port 8001 --reload"
$okSim = Esperar-Servicio "Simulador" "http://localhost:8001/health" 40

# Un segundo banco, con otros clientes y movimientos: para probar que la app
# recibe más de un banco a la vez (RF-07). Si no levanta, lo demás sigue igual.
Paso "Levantando el segundo banco: Banco Austral (8002)"
Abrir-Ventana "Velvet - Banco Austral :8002" (Join-Path $Raiz "simulador") "$EnvSim`$env:SFA_BANCO = 'austral'; & '$Py' -m uvicorn app.main:app --host $Escucha --port 8002 --reload"
$null = Esperar-Servicio "Banco Austral" "http://localhost:8002/health" 40

Paso "Levantando el backend (8000)"
Abrir-Ventana "Velvet - Backend :8000" (Join-Path $Raiz "backend") "$EnvApi& '$Py' -m uvicorn api.main:app --host $Escucha --port 8000 --reload"
$okApi = Esperar-Servicio "Backend" "http://localhost:8000/health" 60

# ── App ─────────────────────────────────────────────────────────────────────
if ($ConApp) {
    Paso "App (8081)"
    Abrir-Ventana "Velvet - App :8081" $Movil "npx expo start --web --port 8081"
    $null = Esperar-Servicio "App" "http://localhost:8081" 120
}
}   # fin del modo ventanas

# ── Resumen ─────────────────────────────────────────────────────────────────
Paso "Todo arriba"
Write-Host "    App ........................ http://localhost:8081"
Write-Host "    Panel del simulador ........ http://localhost:8001/panel"
Write-Host "    Panel del Banco Austral .... http://localhost:8002/panel"
Write-Host "    Administración del banco ... http://localhost:8001/admin  (y :8002/admin)"
Write-Host "    API (documentación) ........ http://localhost:8000/docs"
Write-Host "    Clientes de prueba ......... http://localhost:8001/simulador/clientes"
Write-Host ""
if ($Red) {
    Write-Host ""
    Write-Host "    DESDE EL CELULAR (misma red Wi-Fi):" -ForegroundColor Green
    Write-Host "    App ........................ http://${Ip}:8081" -ForegroundColor Green
    Write-Host "    Administración del banco ... http://${Ip}:8001/admin" -ForegroundColor Green
}
Write-Host ""
if ($UsarPm2) {
    Write-Host "    Con PM2: si un servicio se cae, se vuelve a levantar solo." -ForegroundColor DarkGray
    Write-Host "    Estado:  pm2 status    ·    Registros:  pm2 logs  (o la carpeta logs\)" -ForegroundColor DarkGray
}
Write-Host "    Para cerrar todo: .\iniciar.cmd -Detener" -ForegroundColor DarkGray
if (-not ($okSim -and $okApi)) { exit 1 }

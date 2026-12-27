# Paso 2 (en la computadora de Seba): crea la llave de librerías y la carga en Cloudflare y en el servidor.
#   powershell -ExecutionPolicy Bypass -File servidor\windows\2-llave-librerias.ps1 -Servidor <direccion> -Acceso <https://...workers.dev>
#
# La llave se inventa acá, al azar, y va directo a los dos lugares que la necesitan. No se muestra en pantalla, no se
# guarda en esta computadora y no pasa por ningún chat. Sirve sólo para el acceso limitado de librerías: no abre la
# base, ni Mercado Libre, ni pedidos. Si se corre de nuevo, crea una llave nueva y reemplaza la anterior en los dos lados.
param(
  [Parameter(Mandatory = $true)][string]$Servidor,
  [Parameter(Mandatory = $true)][string]$Acceso
)
$ErrorActionPreference = 'Stop'
$llaveSsh = Join-Path (Join-Path $HOME '.ssh') 'amado_servidor'
$Acceso = $Acceso.TrimEnd('/')

if ($Servidor -notmatch '^[0-9a-fA-F.:]+$') { Write-Host 'La direccion del servidor no tiene forma de direccion.' -ForegroundColor Red; exit 1 }
if ($Acceso -notmatch '^https://[a-z0-9.-]+\.workers\.dev$') { Write-Host 'La direccion del acceso tiene que ser https://....workers.dev' -ForegroundColor Red; exit 1 }
if (-not (Test-Path $llaveSsh)) { Write-Host 'Falta la llave del servidor: primero va el paso 1 (1-llave-ssh.ps1).' -ForegroundColor Red; exit 1 }
if (-not (Test-Path 'worker-librerias\wrangler.toml')) { Write-Host 'Hay que correrlo parado en la carpeta del proyecto (amadolibros-web).' -ForegroundColor Red; exit 1 }
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { Write-Host 'Falta Node.js (npx).' -ForegroundColor Red; exit 1 }
$ssh = @('-i', $llaveSsh, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=20', "root@$Servidor")

Write-Host '1 de 5. Probando la entrada al servidor...'
$quien = & ssh @ssh 'id -un vintage 2>/dev/null || echo falta'
if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudo entrar al servidor. No se creo ninguna llave.' -ForegroundColor Red; exit 1 }
if ("$quien".Trim() -ne 'vintage') { Write-Host 'El servidor todavia no termino de instalarse. No se creo ninguna llave.' -ForegroundColor Red; exit 1 }

Write-Host '2 de 5. Entrando a Cloudflare (si hace falta, se abre el navegador para iniciar sesion)...'
# Los avisos de wrangler salen por el canal de errores, y Windows PowerShell 5 los toma como falla si se juntan con
# la salida. Por eso wrangler corre dentro de cmd, que junta los dos canales antes de que PowerShell los vea.
$wrangler = 'npx --yes wrangler@3.114.17'
$quienCf = (& cmd /c "$wrangler whoami 2>&1" | Out-String)
if ($LASTEXITCODE -ne 0 -or $quienCf -match 'not authenticated') {
  & cmd /c "$wrangler login"
  if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudo entrar a Cloudflare. No se creo ninguna llave.' -ForegroundColor Red; exit 1 }
}

# 32 bytes al azar del generador seguro de Windows, escritos como 64 letras y numeros.
$bytes = New-Object byte[] 32
$azar = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$azar.GetBytes($bytes); $azar.Dispose()
$llave = -join ($bytes | ForEach-Object { $_.ToString('x2') })

Write-Host '3 de 5. Cargando la llave en Cloudflare...'
$llave | & cmd /c "$wrangler secret put LIBRERIAS_TOKEN --config worker-librerias/wrangler.toml 2>&1" | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host 'Cloudflare no acepto la llave. En el servidor no se cambio nada.' -ForegroundColor Red; exit 1 }

Write-Host '4 de 5. Cargando la llave en el servidor...'
# Va por la entrada del comando, nunca como texto del comando. tr saca los saltos de línea de Windows.
$guardar = "umask 077; f=/etc/vintage/librerias; tr -d '\r' > `$f.nuevo && grep -q '^LIBRERIAS_TOKEN=[0-9a-f]\{64\}`$' `$f.nuevo && chown root:vintage `$f.nuevo && chmod 640 `$f.nuevo && mv `$f.nuevo `$f.secret && echo guardada"
$hecho = "LIBRERIAS_URL=$Acceso`nLIBRERIAS_TOKEN=$llave`n" | & ssh @ssh $guardar
if ("$hecho".Trim() -ne 'guardada') { Write-Host 'El servidor no guardo la llave. En Cloudflare quedo la nueva: hay que volver a correr este paso.' -ForegroundColor Red; exit 1 }

Write-Host '5 de 5. Comprobando que el acceso ya atiende con la llave nueva...'
$ok = $false
foreach ($intento in 1..6) {
  Start-Sleep -Seconds 5
  try {
    $r = Invoke-RestMethod -Method Post -Uri "$Acceso/op" -Headers @{ Authorization = "Bearer $llave" } -ContentType 'application/json' -Body '{"op":"resumen","args":{"fuente":"gestalt"}}' -TimeoutSec 30
    if ($r.ok) { $ok = $true; break }
  } catch { }
}
$llave = $null; $bytes = $null
if (-not $ok) { Write-Host 'La llave quedo cargada en los dos lados, pero el acceso todavia no la reconoce. Avisarle a Claude.' -ForegroundColor Yellow; exit 1 }
Write-Host ''
Write-Host 'LISTO. La llave de librerias quedo en Cloudflare y en el servidor, y el acceso la reconoce.' -ForegroundColor Green
Write-Host 'No se guardo en esta computadora ni se mostro. Avisale a Claude que el paso 2 termino bien.'

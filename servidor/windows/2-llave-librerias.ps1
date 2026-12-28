# Paso 2 (en la computadora de Seba): crea la llave de librerías y la carga en Cloudflare y en el servidor.
#   powershell -NoProfile -ExecutionPolicy Bypass -File servidor\windows\2-llave-librerias.ps1 -Servidor <direccion> -Acceso <https://amado-librerias....workers.dev>
#
# La llave se inventa acá, al azar, y va directo a los dos lugares que la necesitan. No se muestra en pantalla ni pasa
# por ningún chat, y el script no la guarda en esta computadora. Sirve sólo para el acceso limitado de librerías: no
# abre la base, ni Mercado Libre, ni pedidos.
#
# Orden: el servidor la recibe aparte, sin usarla; después va a Cloudflare; y al final el propio servidor la prueba y
# recién entonces la empieza a usar. Si algo falla en el medio, se vuelve a correr entero: crea otra llave.
# Al terminar, el lector del servidor queda prendido y en espera: lee sólo las tiendas que se le pasen desde el repositorio.
param(
  [Parameter(Mandatory = $true)][string]$Servidor,
  [Parameter(Mandatory = $true)][string]$Acceso
)
$ErrorActionPreference = 'Stop'
# Texto simple y sin marca inicial (BOM) hacia los programas, sin depender del perfil de Windows.
$OutputEncoding = [System.Text.Encoding]::ASCII
# Si la consola esta en UTF-8, Windows PowerShell 5 agrega esa marca igual, por su cuenta: hay que cambiarle la entrada.
try { [Console]::InputEncoding = [System.Text.Encoding]::ASCII } catch { }
# Que wrangler tape los datos sensibles en su registro, aunque la computadora tuviera puesto lo contrario.
$env:WRANGLER_LOG_SANITIZE = 'true'
$llaveSsh = Join-Path (Join-Path $HOME '.ssh') 'amado_servidor'
$Acceso = $Acceso.TrimEnd('/')
$wrangler = 'npx --yes wrangler@3.114.17'
$remoto = 'bash /opt/amadolibros-web/servidor/cargar-llave.sh'

function Cortar([string]$mensaje) { Write-Host $mensaje -ForegroundColor Red; exit 1 }
# Corre una orden en el servidor. Devuelve el codigo de salida y lo que contesto. StrictHostKeyChecking=yes: solo habla
# con el servidor que esta computadora ya conoce. Los avisos de ssh no cortan el script: decide el codigo de salida.
function Servidor([string]$orden, [string]$entrada = '') {
  $ErrorActionPreference = 'Continue'
  $texto = $entrada | & ssh -T -i $llaveSsh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 "root@$Servidor" "$remoto $orden"
  $codigo = $LASTEXITCODE
  return @{ codigo = $codigo; texto = "$texto".Trim() }
}

if ($Servidor -notmatch '^[0-9a-fA-F.:]+$') { Cortar 'La direccion del servidor no tiene forma de direccion.' }
if ($Acceso -notmatch '^https://amado-librerias\.[a-z0-9-]+\.workers\.dev$') { Cortar 'La direccion del acceso tiene que ser https://amado-librerias....workers.dev' }
if (-not (Test-Path $llaveSsh)) { Cortar 'Falta la llave del servidor: primero va el paso 1 (1-llave-ssh.ps1).' }
if (-not (Test-Path (Join-Path 'worker-librerias' 'wrangler.toml'))) { Cortar 'Hay que correrlo parado en la carpeta del proyecto (amadolibros-web).' }
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { Cortar 'Falta Node.js (npx).' }

# Prueba con un texto cualquiera que a los programas les llega exacto lo que se les manda, antes de crear la llave.
'prueba-de-envio' | & cmd /d /c 'findstr /x prueba-de-envio' | Out-Null
if ($LASTEXITCODE -ne 0) { Cortar 'Esta consola le agrega algo a lo que se manda. No se creo ninguna llave. Avisarle a Claude.' }

Write-Host '1 de 5. Probando la entrada al servidor...'
$r = Servidor 'listo'
if ($r.codigo -eq 255) { Cortar 'No se pudo entrar al servidor, o no es el que esta computadora conoce. No se creo ninguna llave.' }
if ($r.codigo -ne 0 -or $r.texto -ne 'listo') { Cortar 'El servidor todavia no tiene la version que hace falta. No se creo ninguna llave.' }

Write-Host '2 de 5. Entrando a Cloudflare (si hace falta, se abre el navegador para iniciar sesion)...'
# Los avisos de wrangler salen por el canal de errores, y Windows PowerShell 5 los toma como falla si se juntan con
# la salida. Por eso wrangler corre dentro de cmd, que junta los dos canales antes de que PowerShell los vea.
$quienCf = (& cmd /d /c "$wrangler whoami 2>&1" | Out-String)
$codigo = $LASTEXITCODE
if ($codigo -ne 0 -or $quienCf -match 'not authenticated') {
  & cmd /d /c "$wrangler login 2>&1"
  if ($LASTEXITCODE -ne 0) { Cortar 'No se pudo entrar a Cloudflare. No se creo ninguna llave.' }
}

# 32 bytes al azar del generador seguro de Windows, escritos como 64 letras y numeros.
$bytes = New-Object byte[] 32
$azar = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$azar.GetBytes($bytes); $azar.Dispose()
$llave = -join ($bytes | ForEach-Object { $_.ToString('x2') })

Write-Host '3 de 5. Dejando la llave nueva en el servidor, sin usarla todavia...'
$r = Servidor 'preparar' "LIBRERIAS_URL=$Acceso`nLIBRERIAS_TOKEN=$llave"
if ($r.codigo -ne 0 -or $r.texto -ne 'preparada') { Cortar 'El servidor no recibio bien la llave. En Cloudflare no se cambio nada.' }

Write-Host '4 de 5. Cargando la llave en Cloudflare...'
$llave | & cmd /d /c "$wrangler secret put LIBRERIAS_TOKEN --config worker-librerias/wrangler.toml 2>&1" | Out-Null
$codigo = $LASTEXITCODE
$llave = $null; $bytes = $null
if ($codigo -ne 0) {
  $r = Servidor 'descartar'
  Cortar 'Cloudflare no confirmo la llave. El servidor sigue como estaba. Hay que volver a correr este paso.'
}

Write-Host '5 de 5. El servidor prueba la llave nueva y la empieza a usar (puede tardar un minuto)...'
$r = Servidor 'activar'
if ($r.codigo -ne 0 -or $r.texto -ne 'activada') { Cortar 'Cloudflare ya tiene la llave nueva, pero el servidor no pudo confirmarla. Hay que volver a correr este paso.' }
Write-Host ''
Write-Host 'LISTO. La llave de librerias quedo en Cloudflare y en el servidor, y el servidor ya entra con ella.' -ForegroundColor Green
Write-Host 'El lector quedo prendido y en espera: todavia no lee ninguna tienda.'
Write-Host 'La llave no se mostro en pantalla. Avisale a Claude que el paso 2 termino bien.'

# Paso 6 (en la computadora de Seba): enciende en el servidor el ejecutor propio de GitHub Actions, o lo quita.
#   powershell -NoProfile -ExecutionPolicy Bypass -File servidor\windows\6-ejecutor-github.ps1 -Servidor <direccion>
#   powershell -NoProfile -ExecutionPolicy Bypass -File servidor\windows\6-ejecutor-github.ps1 -Servidor <direccion> -Quitar
#
# Nadie escribe ni ve ningun codigo: GitHub da un codigo de registro que vale una hora, esta computadora se lo lleva al
# servidor por la entrada del comando y el servidor lo usa una sola vez. No se muestra, no se guarda aca y no va al repositorio.
# El servidor lo acepta solo si "ejecutor" ya figura en servidor/encendidos de la version aprobada.
# Con el repositorio publico no registra nada, salvo que se agregue -RepoPublico (ver la seccion de seguridad del PR).
# -Quitar es el boton de apagado: para el ejecutor en el servidor y lo borra de GitHub, sin esperar ninguna version.
param(
  [Parameter(Mandatory = $true)][string]$Servidor,
  [switch]$Quitar,
  [switch]$RepoPublico
)
$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::ASCII
# Con la consola en UTF-8, Windows PowerShell 5 agrega una marca al principio de lo que manda: se evita asi.
try { [Console]::InputEncoding = [System.Text.Encoding]::ASCII } catch { }
$llaveSsh = Join-Path (Join-Path $HOME '.ssh') 'amado_servidor'
$repo = 'trexxeseba/amadolibros-web'
$nombre = 'amado-servidor-*'
$remoto = 'bash /opt/amadolibros-web/servidor/ejecutor.sh'

function Cortar([string]$mensaje) { Write-Host $mensaje -ForegroundColor Red; exit 1 }
function Servidor([string]$orden, [string]$entrada = '') {
  $ErrorActionPreference = 'Continue'
  $texto = $entrada | & ssh -T -i $llaveSsh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 "root@$Servidor" "$remoto $orden"
  $codigoSalida = $LASTEXITCODE
  return @{ codigo = $codigoSalida; texto = "$texto".Trim() }
}
# Pide algo a GitHub y devuelve la respuesta ya leida, o nada si fallo. Los avisos de gh no cortan el script.
function GitHub([string]$pedido) {
  $texto = (& cmd /d /c "gh api $pedido 2>nul" | Out-String)
  if ($LASTEXITCODE -ne 0 -or -not $texto.Trim()) { return $null }
  try { return ($texto | ConvertFrom-Json) } catch { return $null }
}
# Los ejecutores con nuestro nombre (uno por instancia), tal como los ve GitHub.
function Ejecutores() {
  $lista = GitHub "repos/$repo/actions/runners"
  $nuestros = @()
  if ($null -ne $lista) { foreach ($e in $lista.runners) { if ($e.name -like $nombre) { $nuestros += $e } } }
  return ,$nuestros
}

if ($Servidor -notmatch '^[0-9a-fA-F.:]+$') { Cortar 'La direccion del servidor no tiene forma de direccion.' }
if (-not (Test-Path $llaveSsh)) { Cortar 'Falta la llave del servidor: primero va el paso 1 (1-llave-ssh.ps1).' }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Cortar 'Falta el programa de GitHub (gh). No se cambio nada.' }
& cmd /d /c 'gh auth status >nul 2>&1'
if ($LASTEXITCODE -ne 0) { Cortar 'El programa de GitHub (gh) no tiene la sesion iniciada. No se cambio nada.' }

if ($Quitar) {
  Write-Host '1 de 2. Parando el ejecutor en el servidor...'
  $r = Servidor 'apagar'
  if ($r.codigo -ne 0 -or $r.texto -ne 'apagado') { Write-Host 'El servidor no contesto. Se sigue igual: se lo borra de GitHub para que no reciba tareas.' -ForegroundColor Yellow }
  Write-Host '2 de 2. Borrandolo de GitHub...'
  foreach ($e in (Ejecutores)) {
    if ("$($e.id)" -notmatch '^[0-9]+$') { continue }
    & cmd /d /c "gh api -X DELETE repos/$repo/actions/runners/$($e.id) 2>&1" | Out-Null
    if ($LASTEXITCODE -ne 0) { Cortar 'GitHub no lo borro. Avisarle a Claude.' }
  }
  Write-Host ''
  Write-Host 'LISTO. El ejecutor quedo apagado y borrado de GitHub.' -ForegroundColor Green
  Write-Host 'Avisale a Claude: hay que borrar la variable EJECUTOR_PRUEBA para que las tareas vuelvan a GitHub.'
  exit 0
}

Write-Host '1 de 4. Mirando si el repositorio ya es privado...'
$datos = GitHub "repos/$repo"
if ($null -eq $datos) { Cortar 'GitHub no contesto. No se registro nada.' }
if ($datos.private -ne $true -and -not $RepoPublico) { Cortar 'El repositorio todavia es publico: no se registra el ejecutor. No se cambio nada. Avisarle a Claude.' }

Write-Host '2 de 4. Preguntando al servidor si esta listo...'
$r = Servidor 'listo'
if ($r.codigo -eq 255) { Cortar 'No se pudo entrar al servidor, o no es el que esta computadora conoce. No se registro nada.' }
if ($r.texto -eq 'no_pedido') { Cortar 'El servidor todavia no tiene aprobado encender el ejecutor. No se registro nada. Avisarle a Claude.' }
if ($r.codigo -ne 0 -or $r.texto -ne 'listo') { Cortar 'El servidor todavia no tiene la version que hace falta. No se registro nada. Avisarle a Claude.' }

Write-Host '3 de 4. Pidiendo a GitHub el codigo de registro y llevandolo al servidor (puede tardar unos minutos)...'
$pase = GitHub "-X POST repos/$repo/actions/runners/registration-token"
if ($null -eq $pase -or "$($pase.token)" -notmatch '^[A-Za-z0-9_-]{20,120}$') { Cortar 'GitHub no dio el codigo de registro. No se registro nada. Avisarle a Claude.' }
$r = Servidor 'recibir' "$($pase.token)"
$pase = $null
if ($r.codigo -ne 0 -or $r.texto -ne 'encendido') { $motivo = ($r.texto -split '\s+')[-1]; Cortar "El servidor no pudo encender el ejecutor ($motivo). Avisarle a Claude." }

Write-Host '4 de 4. Esperando a que GitHub lo vea conectado...'
$visto = $false
for ($i = 0; $i -lt 12 -and -not $visto; $i++) {
  foreach ($e in (Ejecutores)) { if ($e.status -eq 'online') { $visto = $true } }
  if (-not $visto) { Start-Sleep -Seconds 5 }
}
Write-Host ''
if ($visto) {
  Write-Host 'LISTO. El ejecutor quedo encendido en el servidor y GitHub lo ve conectado.' -ForegroundColor Green
  Write-Host 'Todavia no corre ninguna tarea. Avisale a Claude que el paso 6 termino bien.'
} else {
  Write-Host 'El servidor lo encendio, pero GitHub todavia no lo muestra conectado.' -ForegroundColor Yellow
  Write-Host 'No hace falta repetir el paso. Avisale a Claude que el paso 6 termino con este aviso.'
}

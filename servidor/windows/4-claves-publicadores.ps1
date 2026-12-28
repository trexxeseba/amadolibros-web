# Paso 4 (en la computadora de Seba): pasa las claves de los publicadores de GitHub al servidor.
#   powershell -NoProfile -ExecutionPolicy Bypass -File servidor\windows\4-claves-publicadores.ps1 -Servidor <direccion>
#
# Nadie escribe ni ve ninguna clave: el servidor da un candado de un solo uso, GitHub cierra las claves con ese candado y
# esta computadora lleva el paquete cerrado. Solo el servidor lo puede abrir. No prende ningun publicador.
param([Parameter(Mandatory = $true)][string]$Servidor)
$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::ASCII
# Con la consola en UTF-8, Windows PowerShell 5 agrega una marca al principio de lo que manda: se evita asi.
try { [Console]::InputEncoding = [System.Text.Encoding]::ASCII } catch { }
$llaveSsh = Join-Path (Join-Path $HOME '.ssh') 'amado_servidor'
$repo = 'trexxeseba/amadolibros-web'
$flujo = 'pasar-claves-servidor.yml'
$remoto = 'bash /opt/amadolibros-web/servidor/recibir-claves.sh'

function Cortar([string]$mensaje) { Write-Host $mensaje -ForegroundColor Red; exit 1 }
function Servidor([string]$orden, [string]$entrada = '') {
  $ErrorActionPreference = 'Continue'
  $texto = $entrada | & ssh -T -i $llaveSsh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 "root@$Servidor" "$remoto $orden"
  $codigo = $LASTEXITCODE
  return @{ codigo = $codigo; texto = "$texto".Trim() }
}
# Si algo falla despues de pedir el candado, el servidor lo destruye.
function Fallar([string]$mensaje) { $r = Servidor 'cancelar'; Cortar $mensaje }

if ($Servidor -notmatch '^[0-9a-fA-F.:]+$') { Cortar 'La direccion del servidor no tiene forma de direccion.' }
if (-not (Test-Path $llaveSsh)) { Cortar 'Falta la llave del servidor: primero va el paso 1 (1-llave-ssh.ps1).' }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Cortar 'Falta el programa de GitHub (gh). No se paso nada.' }
& cmd /d /c 'gh auth status >nul 2>&1'
if ($LASTEXITCODE -ne 0) { Cortar 'El programa de GitHub (gh) no tiene la sesion iniciada. No se paso nada.' }

Write-Host '1 de 4. Pidiendo el candado al servidor...'
$r = Servidor 'abrir'
if ($r.codigo -ne 0 -or $r.texto -notmatch '^[A-Za-z0-9+/=]{1000,6000}$') { Cortar 'El servidor no dio el candado. No se paso nada.' }
$candado = $r.texto

Write-Host '2 de 4. GitHub cierra las claves con ese candado (tarda un minuto)...'
$pase = [guid]::NewGuid().ToString('N')
& cmd /d /c "gh workflow run $flujo --repo $repo --ref main -f pase=$pase -f candado=$candado 2>&1" | Out-Null
if ($LASTEXITCODE -ne 0) { Fallar 'GitHub no acepto el pedido. No se paso nada.' }
$id = $null; $estado = ''; $final = ''
for ($i = 0; $i -lt 40 -and $estado -ne 'completed'; $i++) {
  Start-Sleep -Seconds 6
  $lista = (& cmd /d /c "gh run list --repo $repo --workflow $flujo --limit 5 --json databaseId,displayTitle,status,conclusion 2>nul" | Out-String)
  if ($LASTEXITCODE -ne 0) { continue }
  $corridas = $lista | ConvertFrom-Json
  foreach ($c in $corridas) { if ($c.displayTitle -like "*$pase*") { $id = $c.databaseId; $estado = $c.status; $final = $c.conclusion } }
}
if ($estado -ne 'completed' -or $final -ne 'success') { Fallar 'GitHub no termino bien. No se paso nada.' }

Write-Host '3 de 4. Llevando el paquete cerrado al servidor...'
$carpeta = Join-Path ([IO.Path]::GetTempPath()) "pase-$pase"
$ErrorActionPreference = 'Continue'
& gh run download $id --repo $repo --name claves-cerradas --dir $carpeta 2>$null | Out-Null
$codigo = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
$archivo = Join-Path $carpeta 'claves-cerradas.txt'
if ($codigo -ne 0 -or -not (Test-Path $archivo)) { Fallar 'No se pudo bajar el paquete. No se paso nada.' }
$paquete = (Get-Content -Raw $archivo).Trim()
Remove-Item -Recurse -Force $carpeta
# El paquete cerrado se borra de GitHub antes de seguir: si el servidor lo rechaza, tampoco queda.
$art = (& cmd /d /c "gh api repos/$repo/actions/runs/$id/artifacts --jq .artifacts[0].id 2>nul" | Out-String).Trim()
if ($art -match '^[0-9]+$') { & cmd /d /c "gh api -X DELETE repos/$repo/actions/artifacts/$art 2>&1" | Out-Null }

Write-Host '4 de 4. El servidor abre y guarda las claves...'
$r = Servidor 'recibir' $paquete
if ($r.codigo -ne 0 -or $r.texto -ne 'guardadas') { $motivo = $r.texto; Fallar "El servidor no guardo las claves ($motivo). Avisarle a Claude." }

Write-Host ''
Write-Host 'LISTO. Las claves de los publicadores quedaron en el servidor.' -ForegroundColor Green
Write-Host 'Ningun publicador quedo prendido. Avisale a Claude que el paso 4 termino bien.'

# Paso 5 (en la computadora de Seba): le da al servidor una llave de solo lectura del repositorio, para que siga
# leyendo si el repositorio pasa a privado.
#   powershell -NoProfile -ExecutionPolicy Bypass -File servidor\windows\5-llave-repo.ps1 -Servidor <direccion>
#   ... -Quitar   saca la llave del servidor y de GitHub: el servidor vuelve a leer sin credencial, como antes.
#   ... -Nuevo    servidor recien creado con el repositorio ya privado: carga la llave y termina la instalacion.
#
# La parte privada de la llave nace en el servidor y no sale de ahi. Lo unico que viaja es la parte publica, que se
# carga en GitHub como llave de despliegue de SOLO LECTURA de este repositorio. No prende ni apaga ningun publicador.
# Mientras la llave no este, o si GitHub no la acepta, el servidor sigue leyendo sin credencial.
param([Parameter(Mandatory = $true)][string]$Servidor, [switch]$Quitar, [switch]$Nuevo)
$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::ASCII
# Con la consola en UTF-8, Windows PowerShell 5 agrega una marca al principio de lo que manda: se evita asi.
try { [Console]::InputEncoding = [System.Text.Encoding]::ASCII } catch { }
$llaveSsh = Join-Path (Join-Path $HOME '.ssh') 'amado_servidor'
$repo = 'trexxeseba/amadolibros-web'
$titulo = 'amado-servidor-lectura'
$remoto = 'bash /opt/amadolibros-web/servidor/llave-repo.sh'
$arranque = '/usr/local/sbin/amado-primer-arranque'

function Cortar([string]$mensaje) { Write-Host $mensaje -ForegroundColor Red; exit 1 }
function Servidor([string]$orden) {
  $ErrorActionPreference = 'Continue'
  $texto = '' | & ssh -T -i $llaveSsh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 "root@$Servidor" $orden
  $codigo = $LASTEXITCODE
  return @{ codigo = $codigo; texto = "$texto".Trim() }
}
# Las llaves de despliegue que GitHub tiene con el nombre de este paso.
function EnGitHub {
  $lista = (& cmd /d /c "gh repo deploy-key list --repo $repo --json id,key,title,readOnly 2>nul" | Out-String)
  if ($LASTEXITCODE -ne 0) { Cortar 'GitHub no dejo ver las llaves del repositorio. No se cambio nada en GitHub.' }
  # En dos pasos: Windows PowerShell 5 entrega la lista entera como un solo objeto si se la filtra en la misma linea.
  $todas = $lista | ConvertFrom-Json
  foreach ($e in $todas) { if ($e.title -eq $titulo) { $e } }
}
function Borrar($entrada) {
  & cmd /d /c "gh repo deploy-key delete $($entrada.id) --repo $repo 2>&1" | Out-Null
  if ($LASTEXITCODE -ne 0) { Cortar 'GitHub no dejo borrar la llave anterior. Avisarle a Claude.' }
}

if ($Servidor -notmatch '^[0-9a-fA-F.:]+$') { Cortar 'La direccion del servidor no tiene forma de direccion.' }
if (-not (Test-Path $llaveSsh)) { Cortar 'Falta la llave del servidor: primero va el paso 1 (1-llave-ssh.ps1).' }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Cortar 'Falta el programa de GitHub (gh). No se cambio nada.' }
& cmd /d /c 'gh auth status >nul 2>&1'
if ($LASTEXITCODE -ne 0) { Cortar 'El programa de GitHub (gh) no tiene la sesion iniciada. No se cambio nada.' }

if ($Quitar) {
  Write-Host '1 de 2. El servidor borra su llave y vuelve a leer sin credencial...'
  $r = Servidor "$remoto quitar"
  if ($r.codigo -ne 0 -or $r.texto -ne 'quitada') { Cortar 'El servidor no borro la llave. No se toco GitHub. Avisarle a Claude.' }
  Write-Host '2 de 2. Sacando la llave de GitHub...'
  foreach ($e in (EnGitHub)) { Borrar $e }
  Write-Host ''
  Write-Host 'LISTO. El servidor lee sin credencial, como antes. Con el repositorio privado no podria leer.' -ForegroundColor Green
  exit 0
}

Write-Host '1 de 3. El servidor crea su llave de solo lectura (la parte privada no sale de ahi)...'
if ($Nuevo) { $r = Servidor "$arranque llave" } else { $r = Servidor "$remoto crear" }
if ($r.codigo -ne 0 -or $r.texto -notmatch '^ssh-ed25519 [A-Za-z0-9+/]{60,80}={0,2}$') { Cortar 'El servidor no dio la parte publica de la llave. No se cambio nada en GitHub.' }
$publica = $r.texto

Write-Host '2 de 3. GitHub recibe la parte publica, solo para leer este repositorio...'
$cargada = $false
foreach ($e in (EnGitHub)) {
  if ("$($e.key)".Trim() -eq $publica) {
    if (-not $e.readOnly) { Cortar 'Esa llave figura en GitHub con permiso de escritura. No se sigue: avisarle a Claude.' }
    $cargada = $true
  } else {
    # Una llave anterior con este nombre (de un servidor que ya no existe): se saca.
    Borrar $e
  }
}
if (-not $cargada) {
  # gh la pide en un archivo: va la parte publica sola, en la carpeta temporal, y se borra apenas termina.
  $nombre = "amado-lectura-$([guid]::NewGuid().ToString('N')).pub"
  $archivo = Join-Path ([IO.Path]::GetTempPath()) $nombre
  [IO.File]::WriteAllText($archivo, "$publica`n", [System.Text.Encoding]::ASCII)
  Push-Location ([IO.Path]::GetTempPath())
  try {
    # Sin --allow-write: GitHub la deja solo para leer.
    & cmd /d /c "gh repo deploy-key add $nombre --repo $repo --title $titulo 2>&1" | Out-Null
    $codigo = $LASTEXITCODE
  } finally {
    Pop-Location
    Remove-Item -Force $archivo
  }
  if ($codigo -ne 0) { Cortar 'GitHub no acepto la llave. El servidor sigue leyendo sin credencial, como antes. Avisarle a Claude.' }
}

if ($Nuevo) {
  Write-Host '   El servidor baja el repositorio con la llave y se instala (tarda unos minutos)...'
  $r = Servidor "$arranque instalar"
  if ($r.codigo -ne 0 -or $r.texto -ne 'instalado') { $motivo = $r.texto -replace '[^a-z_]', ''; Cortar "El servidor no termino la instalacion ($motivo). Avisarle a Claude." }
  $r = Servidor "$remoto crear"
  if ($r.codigo -ne 0 -or $r.texto -ne $publica) { Cortar 'El servidor no dejo lista la llave para los publicadores. Avisarle a Claude.' }
}

Write-Host '3 de 3. El servidor prueba que GitHub acepta la llave...'
$bien = $false; $motivo = ''
for ($i = 0; $i -lt 4 -and -not $bien; $i++) {
  if ($i -gt 0) { Start-Sleep -Seconds 5 }
  $r = Servidor "$remoto probar"
  $bien = ($r.codigo -eq 0 -and $r.texto -eq 'bien')
  $motivo = $r.texto -replace '[^a-z_]', ''
}
if (-not $bien) { Cortar "El servidor no pudo leer con la llave ($motivo). Sigue leyendo sin credencial, como antes. Avisarle a Claude." }

Write-Host ''
Write-Host 'LISTO. El servidor ya puede leer el repositorio con su llave de solo lectura.' -ForegroundColor Green
Write-Host 'En menos de media hora, el paso "Estado del servidor" de "Vintage latido de la campana" dice repo_lectura con_credencial.'
Write-Host 'No se prendio ni se apago nada. Avisale a Claude que el paso 5 termino bien.'

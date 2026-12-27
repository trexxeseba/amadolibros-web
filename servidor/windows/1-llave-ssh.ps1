# Paso 1 (en la computadora de Seba): crea la llave para entrar al servidor de Amado.
#   powershell -ExecutionPolicy Bypass -File servidor\windows\1-llave-ssh.ps1
#
# Crea dos archivos en la carpeta .ssh del usuario: la parte privada (no sale nunca de esta computadora) y la parte
# pública (se puede mostrar y es la que se le da al servidor). Si la llave ya existe, no la pisa: muestra la pública.
$ErrorActionPreference = 'Stop'
$carpeta = Join-Path $HOME '.ssh'
$archivo = Join-Path $carpeta 'amado_servidor'

if (-not (Get-Command ssh-keygen -ErrorAction SilentlyContinue)) {
  Write-Host 'Falta el programa OpenSSH de Windows.' -ForegroundColor Red
  Write-Host 'Se instala en: Configuracion > Sistema > Caracteristicas opcionales > Agregar > "Cliente OpenSSH".'
  exit 1
}
if (-not (Test-Path $carpeta)) { New-Item -ItemType Directory -Path $carpeta | Out-Null }

if (Test-Path $archivo) {
  Write-Host 'La llave ya existia: no se toco.'
} else {
  # Sin contraseña propia: la van a usar los pasos siguientes sin preguntar. La protege la sesion de Windows.
  & cmd /c "ssh-keygen -q -t ed25519 -C amado-servidor -N `"`" -f `"$archivo`""
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path "$archivo.pub")) { Write-Host 'No se pudo crear la llave.' -ForegroundColor Red; exit 1 }
  Write-Host 'Llave creada.'
}

$publica = (Get-Content "$archivo.pub" -Raw).Trim()
try { Set-Clipboard -Value $publica; $copiada = $true } catch { $copiada = $false }
Write-Host ''
Write-Host 'PARTE PUBLICA (esta linea se puede compartir; es la que hay que pasarle a Claude):' -ForegroundColor Green
Write-Host $publica
Write-Host ''
if ($copiada) { Write-Host 'Ya quedo copiada: alcanza con pegarla en el chat.' }
Write-Host "La parte privada quedo en $archivo y no se comparte con nadie."

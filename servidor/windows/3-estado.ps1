# Mirar cómo está el servidor de Amado, desde la computadora de Seba. Sólo lee: no cambia nada ni muestra llaves.
#   powershell -ExecutionPolicy Bypass -File servidor\windows\3-estado.ps1 -Servidor <direccion>
param([Parameter(Mandatory = $true)][string]$Servidor)
$ErrorActionPreference = 'Stop'
$llaveSsh = Join-Path (Join-Path $HOME '.ssh') 'amado_servidor'
if ($Servidor -notmatch '^[0-9a-fA-F.:]+$') { Write-Host 'La direccion del servidor no tiene forma de direccion.' -ForegroundColor Red; exit 1 }
if (-not (Test-Path $llaveSsh)) { Write-Host 'Falta la llave del servidor: primero va el paso 1 (1-llave-ssh.ps1).' -ForegroundColor Red; exit 1 }
$mirar = @'
echo "Version instalada: $(git -C /opt/amadolibros-web rev-parse --short HEAD 2>/dev/null || echo sin_instalar)"
echo "Instalador: $(tail -1 /var/log/vintage-instalar.log 2>/dev/null || echo sin_registro)"
echo "Llave de librerias: $(grep -q '^LIBRERIAS_TOKEN=[0-9a-f]\{64\}$' /etc/vintage/librerias.secret 2>/dev/null && echo cargada || echo falta)"
echo "Lector de librerias: $([ -e /etc/vintage/librerias-encendido ] && echo encendido || echo apagado), servicio $(systemctl is-active vintage-librerias.service 2>/dev/null)"
echo "Publicador SBS: $([ -e /etc/vintage/sbs-encendido ] && echo encendido || echo apagado)"
echo "Sigue la version aprobada: $(systemctl is-active vintage-version.timer 2>/dev/null)"
echo "Lectura del repositorio: $(grep -xE 'anonimo|con_credencial|anonimo_fallo_credencial' /var/lib/vintage-version/lectura 2>/dev/null || echo sin_dato), llave de solo lectura $([ -s /etc/vintage/repo-lectura/llave ] && [ -s /var/lib/vintage/repo-lectura/llave ] && echo cargada || echo falta)"
echo "Entrada con contrasena: $(sshd -T 2>/dev/null | sed -n 's/^passwordauthentication //p')"
echo "Puertos abiertos:"; ufw status | sed -n '/ALLOW/p'
echo "Memoria libre (MB): $(free -m | awk '/^Mem/{print $7}') de $(free -m | awk '/^Mem/{print $2}')"
echo "Ultimas lineas del lector:"; journalctl -u vintage-librerias -n 8 --no-pager -o cat 2>/dev/null
'@
($mirar -replace "`r", '') | & ssh -i $llaveSsh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=20 "root@$Servidor" 'bash -s'
if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudo entrar al servidor.' -ForegroundColor Red; exit 1 }

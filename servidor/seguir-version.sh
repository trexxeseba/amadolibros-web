#!/usr/bin/env bash
# Pone el servidor en la versión aprobada. La versión aprobada es una rama aparte (por defecto servidor-aprobado),
# que sólo avanza cuando alguien aprueba pasarle lo de main: el servidor nunca corre código recién mergeado.
# Lo llama systemd cada hora (vintage-version.timer). No abre puertos ni recibe órdenes de afuera.
set -euo pipefail
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
RAMA=$(cat "${VINTAGE_VERSION_ARCHIVO:-/etc/vintage/version-aprobada}" 2>/dev/null || echo servidor-aprobado)
[[ "$RAMA" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "Nombre de versión inválido."; exit 1; }
exec 9>"${VINTAGE_VERSION_LOCK:-/run/vintage-version.lock}"
flock -n 9 || exit 0
cd "$REPO"
git fetch -q --depth=1 origin "$RAMA"
NUEVA=$(git rev-parse FETCH_HEAD)
[ "$NUEVA" != "$(git rev-parse HEAD)" ] || exit 0
git checkout -q --force --detach FETCH_HEAD
echo "Versión aprobada nueva: $(git rev-parse --short HEAD). Se reinstala."
bash servidor/instalar.sh
# El lector toma el código nuevo en su próximo arranque; si está corriendo, se reinicia (retoma la misma vuelta).
systemctl try-restart vintage-librerias.service

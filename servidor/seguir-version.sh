#!/usr/bin/env bash
# Pone el servidor en la versión aprobada. La versión aprobada es una rama aparte (por defecto servidor-aprobado),
# que sólo avanza cuando alguien aprueba pasarle lo de main: el servidor nunca corre código recién mergeado.
# Lo llama systemd cada 5 minutos (vintage-version.timer). No abre puertos ni recibe órdenes de afuera.
set -euo pipefail
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
RAMA=$(cat "${VINTAGE_VERSION_ARCHIVO:-/etc/vintage/version-aprobada}" 2>/dev/null || echo servidor-aprobado)
[[ "$RAMA" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "Nombre de versión inválido."; exit 1; }
exec 9>"${VINTAGE_VERSION_LOCK:-/run/vintage-version.lock}"
flock -n 9 || exit 0
# Con el candado tomado no hay otra revisión en curso: un candado de git que quedó de un corte (reinicio o corte de luz en medio
# de un fetch o un checkout) no es de nadie. git no lo saca solo y, mientras esté, falla todo pedido: el servidor no recibiría más versiones.
rm -f "$REPO/.git/index.lock" "$REPO/.git/shallow.lock"
# La versión se da por instalada recién cuando la instalación terminó bien y queda anotada acá. Si la instalación falla
# a mitad, no se anota: el código vuelve a la versión anterior y a los 5 minutos se intenta de nuevo.
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
cd "$REPO"
git fetch -q --depth=1 origin "$RAMA"
NUEVA=$(git rev-parse FETCH_HEAD)
[ "$NUEVA" != "$(cat "$MARCA" 2>/dev/null || true)" ] || exit 0
ANTERIOR=$(git rev-parse HEAD)
# Si la instalación anterior quedó cortada (un reinicio, o el tiempo máximo), el código ya es el nuevo pero sin instalar:
# volver "al de antes" sería quedarse en ése. Se vuelve a la última versión que quedó anotada como instalada, si está acá.
INSTALADA=$(cat "$MARCA" 2>/dev/null || true)
if [[ "$INSTALADA" =~ ^[0-9a-f]{40}$ ]] && git cat-file -e "$INSTALADA^{commit}" 2>/dev/null; then ANTERIOR=$INSTALADA; fi
git checkout -q --force --detach FETCH_HEAD
echo "Versión aprobada nueva: $(git rev-parse --short HEAD). Se instala."
if ! bash servidor/instalar.sh; then
  git checkout -q --force --detach "$ANTERIOR"
  echo "La instalación falló. Queda la versión anterior ($(git rev-parse --short HEAD)); se reintenta en la próxima revisión."
  exit 1
fi
# El lector toma el código nuevo en su próximo arranque; si está corriendo, se reinicia (retoma la misma vuelta).
systemctl try-restart vintage-librerias.service
install -d -m 755 "$(dirname "$MARCA")"
echo "$NUEVA" > "$MARCA"
echo "Versión instalada: $(git rev-parse --short HEAD)."

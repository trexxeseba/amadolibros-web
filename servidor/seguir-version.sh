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
# La versión se da por instalada recién cuando la instalación terminó bien y queda anotada acá. Si la instalación falla
# a mitad, no se anota: el código vuelve a la versión anterior y a los 5 minutos se intenta de nuevo.
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
cd "$REPO"
# Con la llave de sólo lectura cargada (servidor/llave-repo.sh) y aceptada por GitHub, se lee con ella: así el servidor sigue
# recibiendo versiones si el repositorio pasa a privado. Sin llave se lee sin credencial, como siempre; y si la llave falla,
# también, en vez de cortar. Cómo leyó queda anotado en un archivo (sólo el estado) que estrenar-sbs.sh pasa a la base.
LECTURA_REPO=anonimo
if [ -r servidor/lectura-repo.sh ]; then
  # shellcheck source=servidor/lectura-repo.sh
  . servidor/lectura-repo.sh
  elegir_lectura "${VINTAGE_ETC:-/etc/vintage}/repo-lectura/llave" "$(git remote get-url origin)"
fi
git fetch -q --depth=1 origin "$RAMA" || {
  rc=$?
  [ "$LECTURA_REPO" = con_credencial ] || exit "$rc"
  lectura_anonima
  git fetch -q --depth=1 origin "$RAMA"
}
if [ -r servidor/lectura-repo.sh ]; then
  install -d -m 755 "$(dirname "$MARCA")"
  echo "$LECTURA_REPO" > "$(dirname "$MARCA")/lectura.nueva"
  mv -f "$(dirname "$MARCA")/lectura.nueva" "$(dirname "$MARCA")/lectura"
fi
NUEVA=$(git rev-parse FETCH_HEAD)
[ "$NUEVA" != "$(cat "$MARCA" 2>/dev/null || true)" ] || exit 0
ANTERIOR=$(git rev-parse HEAD)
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

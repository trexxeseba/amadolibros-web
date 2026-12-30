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
# Traer la versión aprobada. Con la llave de sólo lectura cargada (servidor/llave-repo.sh) y aceptada por GitHub, se lee con
# ella: así el servidor sigue recibiendo versiones si el repositorio pasa a privado. Sin llave se lee sin credencial, como
# siempre; y si la llave falla, también, en vez de cortar. La forma de leer se elige acá, pegada al pedido: probar la llave
# cuesta un pedido a GitHub, y nada de lo que esta revisión hace sin red lo espera. Si elegirla falla por lo que sea (el
# ayudante no está o está roto), no rompe la revisión: se lee sin credencial. Con la llave, el pedido tiene un máximo de
# espera; vencido, se intenta sin credencial, igual que hoy.
# Cómo leyó queda anotado en un archivo (sólo el estado) que estrenar-sbs.sh pasa a la base. Se anota también cuando el
# pedido falla: si la llave deja de servir con el repositorio ya privado, afuera se ve que dejó de leer con ella.
LECTURA_REPO=anonimo
anotar_lectura() {
  local anotada
  [ -r servidor/lectura-repo.sh ] || return 0
  # Sólo el estado, y sólo si cambió. Si no se puede anotar, la revisión sigue.
  [[ "${LECTURA_REPO:-}" =~ ^(anonimo|con_credencial|anonimo_fallo_credencial)$ ]] || LECTURA_REPO=anonimo
  anotada=$(dirname "$MARCA")/lectura
  [ "$(cat "$anotada" 2>/dev/null || true)" != "$LECTURA_REPO" ] || return 0
  { install -d -m 755 "$(dirname "$MARCA")" && echo "$LECTURA_REPO" > "$anotada.nueva" && mv -f "$anotada.nueva" "$anotada"; } 2>/dev/null || true
}
traer_aprobada() {
  local rc=0
  if [ -r servidor/lectura-repo.sh ]; then
    # shellcheck source=servidor/lectura-repo.sh
    . servidor/lectura-repo.sh || true
    elegir_lectura "${VINTAGE_ETC:-/etc/vintage}/repo-lectura/llave" "$(git remote get-url origin 2>/dev/null || true)" || true
  fi
  if [ "${LECTURA_REPO:-anonimo}" = con_credencial ]; then
    if ! timeout -k 5 "${VINTAGE_VERSION_ESPERA:-180}" git fetch -q --depth=1 origin "$RAMA"; then
      lectura_anonima || true
      LECTURA_REPO=anonimo_fallo_credencial
      git fetch -q --depth=1 origin "$RAMA" || rc=$?
    fi
  else
    git fetch -q --depth=1 origin "$RAMA" || rc=$?
  fi
  anotar_lectura
  return "$rc"
}
traer_aprobada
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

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
INSTALADA=$(cat "$MARCA" 2>/dev/null || true)
ANTERIOR=$(git rev-parse HEAD)
# Si la instalación anterior quedó cortada (un reinicio, o el tiempo máximo), el código ya es el nuevo pero sin instalar:
# volver "al de antes" sería quedarse en ése. Se vuelve a la última versión que quedó anotada como instalada, si está acá.
if [[ "$INSTALADA" =~ ^[0-9a-f]{40}$ ]] && git cat-file -e "$INSTALADA^{commit}" 2>/dev/null; then ANTERIOR=$INSTALADA; fi

# Volver el código al commit anterior no alcanza: instalar.sh copia guiones a $EJECUTABLES y unidades a $UNIDADES, recarga
# systemd y habilita horarios. Si falla después de copiar, quedarían los guiones y unidades de la versión nueva corriendo
# con el código de la anterior. Por eso, antes de instalar se guarda una copia de lo instalado, y si la instalación falla
# se repone tal cual estaba: no depende de la red ni de volver a correr ningún instalador, y se hace una sola vez.
EJECUTABLES=${VINTAGE_EJECUTABLES:-/usr/local/lib/vintage}
UNIDADES=${VINTAGE_UNIDADES:-/etc/systemd/system}
ETC=${VINTAGE_ETC:-/etc/vintage}
RESPALDO=$(dirname "$MARCA")/antes-de-instalar
# Unidades de Vintage instaladas y sus enlaces de "habilitada" (en las carpetas *.wants), con la ruta desde $UNIDADES.
unidades_puestas() { [ ! -d "$UNIDADES" ] || (cd "$UNIDADES" && find . -name 'vintage-*' ! -type d); }
guardar_instalado() {
  rm -rf "$RESPALDO"
  install -d -m 700 "$RESPALDO" "$RESPALDO/ejecutables" "$RESPALDO/unidades"
  [ ! -d "$EJECUTABLES" ] || (cd "$EJECUTABLES" && find . ! -type d -exec cp -a --parents -t "$RESPALDO/ejecutables" {} +)
  [ ! -d "$UNIDADES" ] || (cd "$UNIDADES" && find . -name 'vintage-*' ! -type d -exec cp -a --parents -t "$RESPALDO/unidades" {} +)
  : > "$RESPALDO/completa"
}
restaurar_instalado() {
  local u f
  [ -e "$RESPALDO/completa" ] || return 1
  # Lo que la instalación fallida agregó o habilitó y antes no estaba: se apaga, se deshabilita y se saca.
  while IFS= read -r u; do
    if [ -e "$RESPALDO/unidades/$u" ] || [ -L "$RESPALDO/unidades/$u" ]; then continue; fi
    systemctl disable --now "$(basename "$u")" >/dev/null 2>&1 || true
    rm -f "$UNIDADES/$u" || return 1
  done < <(unidades_puestas)
  # Cada archivo se reemplaza por uno nuevo (no se pisa el contenido): un guion que esté corriendo sigue con el suyo.
  # Se copia archivo por archivo: copiar la carpeta entera le pondría a /etc/systemd/system los permisos de la copia guardada.
  if [ -d "$UNIDADES" ]; then
    (cd "$RESPALDO/unidades" && find . ! -type d -exec cp -a --remove-destination --parents -t "$UNIDADES" {} +) || return 1
  fi
  if [ -d "$EJECUTABLES" ] || [ -n "$(ls -A "$RESPALDO/ejecutables")" ]; then
    install -d -m 755 "$EJECUTABLES" || return 1
    (cd "$RESPALDO/ejecutables" && find . ! -type d -exec cp -a --remove-destination --parents -t "$EJECUTABLES" {} +) || return 1
    for f in "$EJECUTABLES"/* "$EJECUTABLES"/.[!.]*; do
      if [ -e "$f" ] && [ ! -e "$RESPALDO/ejecutables/$(basename "$f")" ]; then rm -rf "$f" || return 1; fi
    done
  fi
  systemctl daemon-reload || return 1
}
# El resultado queda en la base (servidor_estado), como lo demás del servidor: se ve desde afuera sin entrar por SSH.
# Con el usuario de los publicadores, igual que estrenar-sbs.sh. Si no se puede anotar, no cambia el resultado.
anotar() {
  systemd-run --quiet --wait --pipe --collect -p User=vintage -p Group=vintage -p "EnvironmentFile=$ETC/publicadores.secret" \
    -p RuntimeMaxSec=60 -p NoNewPrivileges=yes -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=yes \
    /usr/local/bin/node "$REPO/scripts/vintage-cloud/servidor-estado.mjs" anotar version_instalacion "$1" "${NUEVA:0:7}" >/dev/null 2>&1 || true
}

if [ "$NUEVA" = "$INSTALADA" ]; then
  # Nada nuevo para instalar. Pero si quedó una vuelta atrás sin terminar y la versión aprobada volvió a ser la instalada
  # (lo normal cuando se retira una versión que no instaló), se termina ahora: código, guiones y unidades de esa versión.
  [ -e "$RESPALDO/pendiente" ] && [ -e "$RESPALDO/completa" ] || exit 0
  git checkout -q --force --detach FETCH_HEAD
  if restaurar_instalado; then
    rm -rf "$RESPALDO"
    echo "Quedaba una vuelta atrás sin terminar: se repusieron los guiones y unidades de la versión instalada ($(git rev-parse --short HEAD))."
    anotar "instalada vuelta_atras_completa"
    exit 0
  fi
  echo "Quedaba una vuelta atrás sin terminar y NO se pudo completar. Se reintenta en la próxima revisión."
  anotar "fallo vuelta_atras_incompleta"
  exit 1
fi

# Si quedó una vuelta atrás sin terminar (corte en medio de instalar, o una restauración que falló), la copia buena es la
# que ya está guardada: no se la reemplaza por lo que haya ahora, que puede estar a medias.
if [ ! -e "$RESPALDO/pendiente" ] || [ ! -e "$RESPALDO/completa" ]; then guardar_instalado; fi
: > "$RESPALDO/pendiente"
git checkout -q --force --detach FETCH_HEAD
echo "Versión aprobada nueva: $(git rev-parse --short HEAD). Se instala."
if ! bash servidor/instalar.sh; then
  git checkout -q --force --detach "$ANTERIOR"
  if restaurar_instalado; then
    rm -f "$RESPALDO/pendiente"
    echo "La instalación falló. Queda la versión anterior ($(git rev-parse --short HEAD)), con sus guiones y unidades repuestos; se reintenta en la próxima revisión."
    anotar "fallo vuelta_atras_completa"
  else
    # No se insiste acá: la copia guardada queda para la próxima revisión, que vuelve a intentar la instalación.
    echo "La instalación falló y NO se pudieron reponer los guiones y unidades de la versión anterior ($(git rev-parse --short HEAD)). Se reintenta en la próxima revisión."
    anotar "fallo vuelta_atras_incompleta"
  fi
  exit 1
fi
# El lector toma el código nuevo en su próximo arranque; si está corriendo, se reinicia (retoma la misma vuelta).
systemctl try-restart vintage-librerias.service
install -d -m 755 "$(dirname "$MARCA")"
echo "$NUEVA" > "$MARCA"
rm -rf "$RESPALDO"
echo "Versión instalada: $(git rev-parse --short HEAD)."
anotar instalada

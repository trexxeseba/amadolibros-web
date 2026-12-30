#!/usr/bin/env bash
# Pone el servidor en la versión aprobada. La versión aprobada es una rama aparte (por defecto servidor-aprobado),
# que sólo avanza cuando alguien aprueba pasarle lo de main: el servidor nunca corre código recién mergeado.
# Lo llama systemd cada 5 minutos (vintage-version.timer). No abre puertos ni recibe órdenes de afuera.
#
# Orden de cada revisión:
#   1. Si quedó una instalación sin cerrar (un corte, o una vuelta atrás que no terminó), primero se repone la última versión
#      buena con lo que hay en la máquina. Sin red. Si no se puede, se corta ahí: no se instala otra cosa encima.
#   2. Recién entonces se le pregunta a GitHub si hay versión nueva.
#   3. Instalar es: traer el código, correr instalar.sh, reiniciar el lector y anotar la versión. Si cualquiera de esos pasos
#      falla, se vuelve atrás entero (código, guiones, unidades) y queda anotado.
set -euo pipefail
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
RAMA=$(cat "${VINTAGE_VERSION_ARCHIVO:-/etc/vintage/version-aprobada}" 2>/dev/null || echo servidor-aprobado)
exec 9>"${VINTAGE_VERSION_LOCK:-/run/vintage-version.lock}"
flock -n 9 || exit 0
# Con el candado tomado no hay otra revisión en curso: un candado de git que quedó de un corte (reinicio o corte de luz en medio
# de un fetch o un checkout) no es de nadie. git no lo saca solo y, mientras esté, falla todo pedido: el servidor no recibiría más versiones.
rm -f "$REPO/.git/index.lock" "$REPO/.git/shallow.lock"
# La versión se da por instalada recién cuando la instalación terminó bien y queda anotada acá.
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
cd "$REPO"
INSTALADA=$(cat "$MARCA" 2>/dev/null || true)
es_version() { [[ "$1" =~ ^[0-9a-f]{40}$ ]]; }

# Volver el código al commit anterior no alcanza: instalar.sh copia guiones a $EJECUTABLES y unidades a $UNIDADES, recarga
# systemd y habilita horarios. Si falla después de copiar, quedarían los guiones y unidades de la versión nueva corriendo
# con el código de la anterior. Por eso, antes de instalar se guarda una copia de lo instalado, y si la instalación falla
# se repone tal cual estaba: no depende de la red ni de volver a correr ningún instalador.
EJECUTABLES=${VINTAGE_EJECUTABLES:-/usr/local/lib/vintage}
UNIDADES=${VINTAGE_UNIDADES:-/etc/systemd/system}
ETC=${VINTAGE_ETC:-/etc/vintage}
# En la copia: ejecutables/ y unidades/ (lo instalado), "version" (la versión buena a la que corresponden), "completa" (la
# copia terminó) y "pendiente" (hay una instalación en curso o sin cerrar; adentro, la versión que se estaba instalando).
RESPALDO=$(dirname "$MARCA")/antes-de-instalar
# Unidades de Vintage instaladas y sus enlaces de "habilitada" (en las carpetas *.wants), con la ruta desde $UNIDADES.
unidades_puestas() { [ ! -d "$UNIDADES" ] || (cd "$UNIDADES" && find . -name 'vintage-*' ! -type d); }
guardar_instalado() {
  rm -rf "$RESPALDO" || return 1
  install -d -m 700 "$RESPALDO" "$RESPALDO/ejecutables" "$RESPALDO/unidades" || return 1
  if [ -d "$EJECUTABLES" ]; then (cd "$EJECUTABLES" && find . ! -type d -exec cp -a --parents -t "$RESPALDO/ejecutables" {} +) || return 1; fi
  if [ -d "$UNIDADES" ]; then (cd "$UNIDADES" && find . -name 'vintage-*' ! -type d -exec cp -a --parents -t "$RESPALDO/unidades" {} +) || return 1; fi
  if es_version "$INSTALADA"; then echo "$INSTALADA" > "$RESPALDO/version" || return 1; fi
  : > "$RESPALDO/completa"
}
# ¿Quedó igual a la copia? Un archivo de más, de menos o distinto, y la vuelta atrás no se da por hecha.
igual_a_la_copia() {
  local u
  while IFS= read -r u; do
    if [ -L "$RESPALDO/unidades/$u" ]; then [ "$(readlink "$UNIDADES/$u" 2>/dev/null)" = "$(readlink "$RESPALDO/unidades/$u")" ] || return 1
    else cmp -s "$RESPALDO/unidades/$u" "$UNIDADES/$u" || return 1; fi
  done < <(cd "$RESPALDO/unidades" && find . ! -type d)
  while IFS= read -r u; do
    [ -e "$RESPALDO/unidades/$u" ] || [ -L "$RESPALDO/unidades/$u" ] || return 1
  done < <(unidades_puestas)
  if [ -d "$EJECUTABLES" ]; then diff -r --no-dereference "$RESPALDO/ejecutables" "$EJECUTABLES" >/dev/null 2>&1 || return 1
  else [ -z "$(ls -A "$RESPALDO/ejecutables")" ] || return 1; fi
}
restaurar_instalado() {
  local u f nombre
  [ -e "$RESPALDO/completa" ] || return 1
  # Lo que la instalación fallida agregó o habilitó y antes no estaba: se apaga, se deshabilita y se saca. Y se comprueba
  # preguntándole a systemd: si lo sigue teniendo habilitado, o no confirma que está parado, la vuelta atrás no terminó
  # y su archivo se deja donde está (sin el archivo, la próxima revisión ya no sabría qué le falta apagar).
  while IFS= read -r u; do
    if [ -e "$RESPALDO/unidades/$u" ] || [ -L "$RESPALDO/unidades/$u" ]; then continue; fi
    nombre=$(basename "$u")
    systemctl disable --now "$nombre" >/dev/null 2>&1 || true
    case "$(systemctl is-enabled "$nombre" 2>/dev/null || true)" in enabled*|linked*) echo "No se pudo deshabilitar $nombre."; return 1;; esac
    case "$(systemctl is-active "$nombre" 2>/dev/null || true)" in inactive|failed) ;; *) echo "No se pudo confirmar que $nombre quedó apagada."; return 1;; esac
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
  igual_a_la_copia || { echo "Lo repuesto no quedó igual a la copia guardada."; return 1; }
}
# El resultado queda en la base (servidor_estado), como lo demás del servidor: se ve desde afuera sin entrar por SSH.
# Con el usuario de los publicadores, igual que estrenar-sbs.sh. Si no se puede anotar, no cambia el resultado.
#   anotar VALOR VERSION
anotar() {
  systemd-run --quiet --wait --pipe --collect -p User=vintage -p Group=vintage -p "EnvironmentFile=$ETC/publicadores.secret" \
    -p RuntimeMaxSec=60 -p NoNewPrivileges=yes -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=yes \
    /usr/local/bin/node "$REPO/scripts/vintage-cloud/servidor-estado.mjs" anotar version_instalacion "$1" "${2:0:7}" >/dev/null 2>&1 || true
}
# Borra la copia. Primero "pendiente", de un solo paso: si un corte deja el borrado a medias, lo que queda ya no cuenta como
# copia buena (reponer desde una copia a medio borrar sacaría guiones que sí tienen que estar).
borrar_copia() { rm -f "$RESPALDO/pendiente" && rm -rf "$RESPALDO"; }
# Vuelve a la versión buena: su código (si se sabe cuál es) y sus guiones y unidades. Da 0 sólo si quedó todo repuesto;
# recién ahí se borra la copia. Si algo no se pudo, la copia y su "pendiente" quedan para la próxima revisión.
#   volver_atras VERSION_BUENA
volver_atras() {
  local bien=si
  if es_version "$1"; then git checkout -q --force --detach "$1" || bien=no; fi
  restaurar_instalado || bien=no
  [ "$bien" = si ] || return 1
  borrar_copia
}

# 1. Antes que nada, y sin red: si quedó una instalación sin cerrar, se cierra.
if [ -e "$RESPALDO/pendiente" ]; then
  EN_CURSO=$(cat "$RESPALDO/pendiente" 2>/dev/null || true)
  if es_version "$EN_CURSO" && [ "$EN_CURSO" = "$INSTALADA" ]; then
    # La versión que se estaba instalando quedó anotada: la instalación terminó bien y el corte fue después, antes de borrar
    # la copia. No hay nada que volver atrás.
    borrar_copia
  elif [ ! -e "$RESPALDO/completa" ]; then
    # Sin copia completa no llegó a tocarse nada (la instalación empieza después de terminarla).
    borrar_copia
  elif volver_atras "$(cat "$RESPALDO/version" 2>/dev/null || true)"; then
    echo "Quedaba una instalación sin terminar: se repusieron el código, los guiones y las unidades de la versión anterior ($(git rev-parse --short HEAD))."
    anotar "fallo vuelta_atras_completa" "$EN_CURSO"
  else
    # No se sigue: instalar otra versión encima de una máquina a medias dejaría mezcladas las dos.
    echo "Quedaba una instalación sin terminar y NO se pudo completar la vuelta atrás. No se instala nada hasta resolverlo; se reintenta en la próxima revisión."
    anotar "fallo vuelta_atras_incompleta" "$EN_CURSO"
    exit 1
  fi
fi

# 2. ¿Hay versión nueva?
[[ "$RAMA" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "Nombre de versión inválido."; exit 1; }
git fetch -q --depth=1 origin "$RAMA"
NUEVA=$(git rev-parse FETCH_HEAD)
[ "$NUEVA" != "$INSTALADA" ] || exit 0
# A dónde volver si falla: la última versión anotada como instalada, si está en la máquina; si no, el código que hay ahora.
ANTERIOR=$(git rev-parse HEAD)
if es_version "$INSTALADA" && git cat-file -e "$INSTALADA^{commit}" 2>/dev/null; then ANTERIOR=$INSTALADA; fi

# 3. Instalar. Todo lo que cambia algo va dentro de instalar_nueva: si un paso falla, se vuelve atrás.
if ! guardar_instalado; then
  echo "No se pudo guardar la copia de lo instalado: no se instala nada; se reintenta en la próxima revisión."
  rm -rf "$RESPALDO" || true
  anotar "fallo sin_copia_previa" "$NUEVA"
  exit 1
fi
echo "$NUEVA" > "$RESPALDO/pendiente"
LECTOR_REINICIADO=no
instalar_nueva() {
  git checkout -q --force --detach FETCH_HEAD || return 1
  echo "Versión aprobada nueva: $(git rev-parse --short HEAD). Se instala."
  bash servidor/instalar.sh || return 1
  # El lector toma el código nuevo en su próximo arranque; si está corriendo, se reinicia (retoma la misma vuelta).
  LECTOR_REINICIADO=si
  systemctl try-restart vintage-librerias.service || return 1
  # La anotación se escribe aparte y se cambia de nombre: nunca queda a medio escribir.
  install -d -m 755 "$(dirname "$MARCA")" || return 1
  echo "$NUEVA" > "$MARCA.nueva" && mv -f "$MARCA.nueva" "$MARCA" || return 1
}
if ! instalar_nueva; then
  rm -f "$MARCA.nueva" || true
  if volver_atras "$ANTERIOR"; then
    echo "La instalación falló. Queda la versión anterior ($(git rev-parse --short HEAD)), con sus guiones y unidades repuestos; se reintenta en la próxima revisión."
    anotar "fallo vuelta_atras_completa" "$NUEVA"
  else
    # No se insiste acá: la copia guardada queda, y la próxima revisión empieza por terminar la vuelta atrás.
    echo "La instalación falló y NO se pudieron reponer los guiones y unidades de la versión anterior. Se reintenta en la próxima revisión."
    anotar "fallo vuelta_atras_incompleta" "$NUEVA"
  fi
  # Si el lector llegó a reiniciarse con el código nuevo, se lo manda de nuevo para que tome el que quedó.
  [ "$LECTOR_REINICIADO" = no ] || systemctl try-restart vintage-librerias.service || true
  exit 1
fi
borrar_copia || true
echo "Versión instalada: $(git rev-parse --short HEAD)."
anotar instalada "$NUEVA"

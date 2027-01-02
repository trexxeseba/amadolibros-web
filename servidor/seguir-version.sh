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
#      falla, se vuelve atrás entero (código, guiones, unidades, y el lector corriendo con eso) y queda anotado.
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
# En la copia: ejecutables/ y unidades/ (lo instalado), "version" (la versión buena a la que corresponden), "lector" (si el
# lector de librerías corría antes de instalar: activo o apagado), "completa" (la copia terminó) y "pendiente" (hay una instalación en curso o sin cerrar; adentro, la versión que se estaba instalando).
RESPALDO=$(dirname "$MARCA")/antes-de-instalar
# Unidades de Vintage instaladas y sus enlaces de "habilitada" (en las carpetas *.wants), con la ruta desde $UNIDADES.
unidades_puestas() { [ ! -d "$UNIDADES" ] || (cd "$UNIDADES" && find . -name 'vintage-*' ! -type d); }
#   guardar_instalado COMMIT_AL_QUE_VOLVER
guardar_instalado() {
  rm -rf "$RESPALDO" || return 1
  install -d -m 700 "$RESPALDO" "$RESPALDO/ejecutables" "$RESPALDO/unidades" || return 1
  if [ -d "$EJECUTABLES" ]; then (cd "$EJECUTABLES" && find . ! -type d -exec cp -a --parents -t "$RESPALDO/ejecutables" {} +) || return 1; fi
  if [ -d "$UNIDADES" ]; then (cd "$UNIDADES" && find . -name 'vintage-*' ! -type d -exec cp -a --parents -t "$RESPALDO/unidades" {} +) || return 1; fi
  # A qué commit hay que volver. Siempre: también en la primera instalación, que no tiene versión anotada.
  es_version "$1" || return 1
  echo "$1" > "$RESPALDO/version" || return 1
  # Cómo está el lector de librerías antes de tocar nada: la vuelta atrás lo tiene que dejar igual.
  case "$(estado_lector)" in
    active|activating|reloading) echo activo > "$RESPALDO/lector" || return 1;;
    inactive|failed|deactivating) echo apagado > "$RESPALDO/lector" || return 1;;
    *) echo "No se pudo saber si el lector de librerías está corriendo."; return 1;;
  esac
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
# El lector de librerías es el único servicio que queda corriendo de una revisión a otra, con el código que había cuando
# arrancó. Si arrancó durante la instalación fallida (lo reinicia este guion, o lo levanta systemd por su cuenta), sigue con
# el código nuevo aunque el disco ya tenga el anterior. Y si la instalación lo paró y no volvió a levantar, quedan las
# librerías sin leer. Por eso la vuelta atrás lo deja como estaba antes de instalar (anotado en la copia, en "lector"):
#   - corría: tiene que quedar corriendo, con un proceso de verdad, arrancado ya con el código repuesto;
#   - estaba apagado: no se enciende. Si alguien lo encendió mientras tanto, se lo reinicia para que tome lo repuesto.
# Si no se confirma, la vuelta atrás no terminó: la revisión siguiente (a los 5 minutos) vuelve a mirar.
LECTOR=vintage-librerias.service
estado_lector() { systemctl is-active "$LECTOR" 2>/dev/null || true; }
proceso_lector() { systemctl show -p MainPID --value "$LECTOR" 2>/dev/null || true; }
lector_con_lo_repuesto() {
  local previo estado antes despues
  previo=$(cat "$RESPALDO/lector" 2>/dev/null || true)
  case "$previo" in activo|apagado) ;; *) echo "La copia guardada no dice si el lector de librerías corría antes de instalar."; return 1;; esac
  estado=$(estado_lector)
  case "$estado" in
    inactive|failed) [ "$previo" = activo ] || return 0;;
    active|activating|reloading|deactivating) ;;
    *) echo "No se pudo saber si el lector de librerías está corriendo."; return 1;;
  esac
  # "lector-reiniciado" dice que, ya con el código repuesto, el proceso que podía tener el código nuevo dejó de existir.
  # Desde ahí, cualquier proceso del lector arrancó con lo repuesto: si corre, no hace falta reiniciarlo de nuevo.
  if [ ! -e "$RESPALDO/lector-reiniciado" ] || [ "$estado" != active ]; then
    antes=$(proceso_lector)
    systemctl restart "$LECTOR" || { echo "No se pudo reiniciar el lector de librerías con el código repuesto."; return 1; }
    despues=$(proceso_lector)
    if [[ ! "$despues" =~ ^[0-9]+$ ]] || { [ "$despues" != 0 ] && [ "$despues" = "$antes" ]; }; then
      echo "No se pudo confirmar que el lector de librerías reinició con el código repuesto."; return 1
    fi
    : > "$RESPALDO/lector-reiniciado" || return 1
    estado=$(estado_lector)
  fi
  # Estaba apagado, alguien lo encendió y al reiniciarlo no quedó corriendo: vuelve a estar como antes de instalar.
  if [ "$previo" = apagado ]; then case "$estado" in inactive|failed) return 0;; esac; fi
  despues=$(proceso_lector)
  if [ "$estado" != active ] || [[ ! "$despues" =~ ^[1-9][0-9]*$ ]]; then
    echo "El lector de librerías no quedó corriendo con el código repuesto (estado: ${estado:-sin respuesta}; proceso: ${despues:-sin respuesta})."; return 1
  fi
}
# Vuelve a la versión buena: su código, sus guiones y unidades, y el lector corriendo con eso. Da 0 sólo si cada cosa quedó
# comprobada; recién ahí se borra la copia. Si algo no se pudo, la copia y su "pendiente" quedan para la próxima revisión.
#   volver_atras COMMIT_AL_QUE_VOLVER
volver_atras() {
  local bien=si
  # El código: tiene que saberse a qué commit volver y quedar parado exactamente ahí.
  if ! es_version "$1"; then echo "La copia guardada no dice a qué versión corresponde."; bien=no
  elif ! git checkout -q --force --detach "$1" 2>/dev/null || [ "$(git rev-parse HEAD 2>/dev/null)" != "$1" ]; then echo "No se pudo volver el código a ${1:0:7}."; bien=no; fi
  restaurar_instalado || bien=no
  # El lector se reinicia sólo con código y guiones ya repuestos: reiniciarlo antes lo dejaría otra vez con lo que no va.
  if [ "$bien" = si ]; then lector_con_lo_repuesto || bien=no; fi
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
[ "$NUEVA" != "$INSTALADA" ] || exit 0
# A dónde volver si falla: la última versión anotada como instalada, si está en la máquina; si no (la primera instalación),
# el código que hay ahora. Ese commit se guarda con la copia: un corte no puede dejar la vuelta atrás sin destino.
ANTERIOR=$(git rev-parse HEAD)
if es_version "$INSTALADA" && git cat-file -e "$INSTALADA^{commit}" 2>/dev/null; then ANTERIOR=$INSTALADA; fi

# 3. Instalar. Todo lo que cambia algo va dentro de instalar_nueva: si un paso falla, se vuelve atrás.
if ! guardar_instalado "$ANTERIOR"; then
  echo "No se pudo guardar la copia de lo instalado: no se instala nada; se reintenta en la próxima revisión."
  rm -rf "$RESPALDO" || true
  anotar "fallo sin_copia_previa" "$NUEVA"
  exit 1
fi
echo "$NUEVA" > "$RESPALDO/pendiente"
instalar_nueva() {
  git checkout -q --force --detach FETCH_HEAD || return 1
  echo "Versión aprobada nueva: $(git rev-parse --short HEAD). Se instala."
  bash servidor/instalar.sh || return 1
  # El lector toma el código nuevo en su próximo arranque; si está corriendo, se reinicia (retoma la misma vuelta).
  systemctl try-restart "$LECTOR" || return 1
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
    echo "La instalación falló y NO se pudo completar la vuelta atrás a la versión anterior. Se reintenta en la próxima revisión."
    anotar "fallo vuelta_atras_incompleta" "$NUEVA"
  fi
  exit 1
fi
borrar_copia || true
echo "Versión instalada: $(git rev-parse --short HEAD)."
anotar instalada "$NUEVA"

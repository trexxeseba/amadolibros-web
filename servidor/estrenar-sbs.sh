#!/usr/bin/env bash
# Enciende lo que pide servidor/encendidos (el vigía de denuncias y SBS), cada uno después de probarlo. Lo llama vintage-estreno.timer, como root.
# Con cada versión aprobada nueva hace una comprobación liviana (keepalive: no publica ni corta la subida de otro).
# Si "sbs" está en la lista: espera que nadie esté publicando, corre la prueba completa (no publica) y enciende sólo si salió
# bien. Una falla se anota y no se repite hasta la próxima versión. Si se saca "sbs" de la lista, lo apaga sin cortar la
# corrida en curso. Si un reinicio corta un paso a la mitad, eso no es una falla: se repite (hasta tres veces).
# El resultado queda en D1 (servidor_estado): sólo estados, nunca claves.
set -euo pipefail
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
ETC=${VINTAGE_ETC:-/etc/vintage}
ESTADO=${VINTAGE_ESTRENO:-/var/lib/vintage-version/estreno}
CORRER=${VINTAGE_CORRER:-/usr/local/lib/vintage/correr-sbs.sh}
RELOJES=(vintage-sbs.timer vintage-sbs-fechas.timer)
# El candado de seguir-version.sh: mientras instala o vuelve atrás, acá no se enciende nada.
CANDADO=${VINTAGE_VERSION_LOCK:-/run/vintage-version.lock}

VERSION=$(cat "$MARCA" 2>/dev/null || true)
# ¿Sigue puesta entera la versión con la que empezó esta corrida? Con una instalación sin cerrar ("pendiente"), la vuelta atrás
# va a reponer los horarios como estaban en la copia: lo que se encendiera ahora quedaría con permiso y sin horario.
version_firme() {
  [ -n "$VERSION" ] && [ ! -e "$(dirname "$MARCA")/antes-de-instalar/pendiente" ] &&
    [ "$VERSION" = "$(cat "$MARCA" 2>/dev/null || true)" ] && [ "$VERSION" = "$(git -C "$REPO" rev-parse HEAD)" ]
}
# Instalación a medias: se espera a que quede anotada.
version_firme || exit 0
mkdir -p "$ESTADO"
PEDIDO=no; if grep -qx sbs "$REPO/servidor/encendidos"; then PEDIDO=si; fi

# Todo lo que usa claves corre con el usuario de los publicadores, igual que el servicio.
como_vintage() {
  systemd-run --quiet --wait --pipe --collect -p User=vintage -p Group=vintage -p "EnvironmentFile=$ETC/publicadores.secret" \
    -p MemoryMax=80% -p "RuntimeMaxSec=$1" -p NoNewPrivileges=yes -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=yes \
    -p ReadWritePaths=/var/lib/vintage "${@:2}"
}
anotar() {
  echo "$1: $2"
  como_vintage 60 /usr/local/bin/node "$REPO/scripts/vintage-cloud/servidor-estado.mjs" anotar "$1" "$2" "${VERSION:0:7}" || true
}
# La última línea de run.mjs (después habla aviso.mjs) es {"estado":...,"error":...,"fase":...,"paso":...}: de la salida se guarda eso y nada más.
resumen() { grep '^{"estado":' "$1" | tail -1 | grep -oE '"(estado|error|fase|paso)":"[a-z0-9_]{1,40}"' | tr -d '"' | tr '\n' ' ' | sed 's/ $//' || true; }
# paso NOMBRE ESTADO_ESPERADO SEGUNDOS: 0 = bien, 75 = ocupado (se reintenta), otro = falló.
paso() {
  local salida rc=0 visto
  salida=$(mktemp)
  como_vintage "$3" "$CORRER" "$1" >"$salida" 2>&1 || rc=$?
  visto=$(resumen "$salida")
  cat "$salida"
  rm -f "$salida"
  [ "$rc" != 75 ] || return 75
  if [ "$rc" = 0 ] && [[ " $visto " == *" estado:$2 "* ]]; then anotar "sbs_$1" "bien"; return 0; fi
  anotar "sbs_$1" "fallo codigo:$rc ${visto:-sin_detalle}"
  return 1
}

# Cada paso se prueba una vez por versión. Al terminar queda en $ESTADO/PASO, en una sola línea, la versión y cómo salió (bien o
# fallo); mientras corre, sólo queda en $ESTADO/PASO.en-curso que empezó y cuántas veces. Así un corte se distingue de una falla:
# la falla no se repite con la misma versión; el corte sí, hasta tres veces, por si es el propio paso el que voltea la máquina.
# Lo que salió bien se recuerda: si después no se pudo encender, se reintenta sólo el encendido.
#   guardar ARCHIVO TEXTO: baja al disco y recién ahí toma su nombre. Un corte de luz deja lo anterior o lo nuevo, nunca un vacío.
guardar() {
  echo "$2" > "$1.nueva" && sync "$1.nueva" && mv -f "$1.nueva" "$1" && sync "$(dirname "$1")"
}
salio() { [ "$(cat "$ESTADO/$1" 2>/dev/null || true)" = "$VERSION $2" ]; }
#   empezar PASO CLAVE: 0 = hay que correrlo ahora.
empezar() {
  local de='' veces=0
  if salio "$1" bien || salio "$1" fallo || salio "$1" encendido; then return 1; fi
  read -r de veces 2>/dev/null < "$ESTADO/$1.en-curso" || true
  if [ "$de" != "$VERSION" ] || [[ ! "$veces" =~ ^[0-9]$ ]]; then veces=0; fi
  if [ "$veces" -ge 3 ]; then terminar "$1" fallo; anotar "$2" "fallo cortado_3_veces"; return 1; fi
  guardar "$ESTADO/$1.en-curso" "$VERSION $((veces + 1))"
}
# La prueba vale sólo si nadie instaló mientras corría, ni siquiera algo que después volvió atrás: toda instalación empieza
# cambiando el código, y git lo anota en logs/HEAD.
huella() { stat -c '%s %Y' "$REPO/.git/logs/HEAD" 2>/dev/null || echo sin_registro; }
misma_maquina() { version_firme && [ "$(huella)" = "$HUELLA" ]; }
# Lo que ya está encendido queda anotado así, también al cambiar de versión: si alguien saca el permiso a mano, no se vuelve
# a encender hasta otra versión.
gastar() { if [ -e "$ETC/$1-encendido" ] && ! salio "$2" encendido; then terminar "$2" encendido; fi; }
#   terminar PASO bien|fallo|encendido
terminar() { guardar "$ESTADO/$1" "$VERSION $2"; rm -f "$ESTADO/$1.en-curso"; }
# No llegó a intentarse (ocupado): no cuenta como intento.
postergar() { rm -f "$ESTADO/$1.en-curso"; }
# Sacado de la lista: si después se vuelve a pedir, aunque sea con la misma versión, se prueba de nuevo.
olvidar() { rm -f "$ESTADO/$1" "$ESTADO/$1.en-curso"; }
#   encender PERMISO HORARIO...
# Primero el horario y al final el permiso: sin permiso la unidad no arranca, y un corte en el medio se vuelve a intentar.
# Con el candado de las instalaciones tomado: si una se cruzara, su vuelta atrás apagaría el horario recién encendido.
# Si no se pudo, se reintenta en la vuelta siguiente, sin repetir la prueba.
encender() {
  local permiso=$1 rc=0; shift
  exec 8>"$CANDADO"
  if ! flock -w "${VINTAGE_ESPERA_INSTALACION:-300}" 8 || ! version_firme; then
    echo "Hay una instalación en curso o cambió la versión: se enciende en otra vuelta."; rc=75
  elif systemctl enable --now "$@" 8>&-; then touch "$ETC/$permiso-encendido"; sync "$ETC/$permiso-encendido" "$ETC"
  else rc=1; fi
  exec 8>&-
  case "$rc" in
    0) anotar "$permiso" encendido;;
    1) anotar "$permiso" "fallo horario_no_habilitado";;
  esac
}

# El vigía de denuncias va primero y no espera a SBS: es lo que cuida la cuenta. Su prueba es una vuelta normal; si falla, queda
# como estaba y se reintenta con la versión siguiente.
if grep -qx vigia "$REPO/servidor/encendidos"; then
  gastar vigia vigia
  if [ ! -e "$ETC/vigia-encendido" ]; then
    if empezar vigia vigia; then
      HUELLA=$(huella); rc=0
      como_vintage 480 /usr/bin/env VINTAGE_RITMO=seguridad "NODE_OPTIONS=--import=$REPO/scripts/vintage-cloud/ritmo-auto.mjs" /usr/local/bin/node "$REPO/scripts/vintage-cloud/vigia.mjs" || rc=$?
      if ! misma_maquina; then postergar vigia
      elif [ "$rc" = 0 ]; then
        terminar vigia bien
      else
        terminar vigia fallo
        anotar vigia fallo
      fi
    fi
    if salio vigia bien; then encender vigia vintage-vigia.timer; gastar vigia vigia; fi
  fi
else
  olvidar vigia
  if [ -e "$ETC/vigia-encendido" ]; then
    systemctl disable --now vintage-vigia.timer
    rm -f "$ETC/vigia-encendido"
    anotar vigia apagado
  fi
fi

[ "$PEDIDO" = si ] || olvidar prueba

# Cómo está leyendo el servidor el repositorio (lo deja seguir-version.sh): con su llave de sólo lectura o sin credencial.
# Se anota cuando cambia, para verlo desde afuera. Es sólo el estado: nunca la llave.
LECTURA=$(cat "$(dirname "$MARCA")/lectura" 2>/dev/null || true)
if [[ "$LECTURA" =~ ^(anonimo|con_credencial|anonimo_fallo_credencial)$ ]] && [ "$LECTURA" != "$(cat "$ESTADO/lectura" 2>/dev/null || true)" ]; then
  echo "repo_lectura: $LECTURA"
  if como_vintage 60 /usr/local/bin/node "$REPO/scripts/vintage-cloud/servidor-estado.mjs" anotar repo_lectura "$LECTURA" "${VERSION:0:7}"; then
    echo "$LECTURA" > "$ESTADO/lectura"
  fi
fi

if [ "$PEDIDO" = no ] && [ -e "$ETC/sbs-encendido" ]; then
  systemctl disable --now "${RELOJES[@]}"
  rm -f "$ETC/sbs-encendido"
  anotar sbs apagado
fi

if empezar keepalive sbs_keepalive; then
  HUELLA=$(huella); rc=0
  paso keepalive token_vigente 1500 || rc=$?
  misma_maquina || rc=75
  case "$rc" in
    0) terminar keepalive bien;;
    75) postergar keepalive; anotar sbs_keepalive esperando_turno;; # Otra corrida en esta máquina: se reintenta.
    *) terminar keepalive fallo;;
  esac
fi

if [ "$PEDIDO" = si ]; then gastar sbs prueba; fi
[ "$PEDIDO" = si ] && [ ! -e "$ETC/sbs-encendido" ] || exit 0
salio keepalive bien || exit 0
if empezar prueba sbs_prueba; then
  HUELLA=$(huella); rc=0
  paso prueba prueba_lista 9000 || rc=$?
  misma_maquina || rc=75
  case "$rc" in
    0) terminar prueba bien;;
    75) postergar prueba; anotar sbs_prueba esperando_turno;;
    *) terminar prueba fallo;;
  esac
fi
if salio prueba bien; then encender sbs "${RELOJES[@]}"; gastar sbs prueba; fi

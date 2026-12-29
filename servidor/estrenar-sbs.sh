#!/usr/bin/env bash
# Enciende lo que pide servidor/encendidos (el vigía de denuncias y SBS), cada uno después de probarlo. Lo llama vintage-estreno.timer, como root.
# Con cada versión aprobada nueva hace una comprobación liviana (keepalive: no publica ni corta la subida de otro).
# Si "sbs" está en la lista: espera que nadie esté publicando, corre la prueba completa (no publica) y enciende sólo si salió
# bien. Una falla se anota y no se repite hasta la próxima versión. Si se saca "sbs" de la lista, lo apaga sin cortar la
# corrida en curso. El resultado queda en D1 (servidor_estado): sólo estados, nunca claves.
set -euo pipefail
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
ETC=${VINTAGE_ETC:-/etc/vintage}
ESTADO=${VINTAGE_ESTRENO:-/var/lib/vintage-version/estreno}
CORRER=${VINTAGE_CORRER:-/usr/local/lib/vintage/correr-sbs.sh}
RELOJES=(vintage-sbs.timer vintage-sbs-fechas.timer)

VERSION=$(cat "$MARCA" 2>/dev/null || true)
# Instalación a medias: se espera a que quede anotada.
[ -n "$VERSION" ] && [ "$VERSION" = "$(git -C "$REPO" rev-parse HEAD)" ] || exit 0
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

# El vigía de denuncias va primero y no espera a SBS: es lo que cuida la cuenta. Su prueba es una vuelta normal; si falla, queda
# como estaba y se reintenta con la versión siguiente.
if grep -qx vigia "$REPO/servidor/encendidos"; then
  if [ ! -e "$ETC/vigia-encendido" ] && [ "$(cat "$ESTADO/vigia" 2>/dev/null || true)" != "$VERSION" ]; then
    echo "$VERSION" > "$ESTADO/vigia"
    if como_vintage 480 /usr/bin/env VINTAGE_RITMO=seguridad "NODE_OPTIONS=--import=$REPO/scripts/vintage-cloud/ritmo-auto.mjs" /usr/local/bin/node "$REPO/scripts/vintage-cloud/vigia.mjs"; then
      touch "$ETC/vigia-encendido"
      systemctl enable --now vintage-vigia.timer
      anotar vigia encendido
    else
      anotar vigia fallo
    fi
  fi
elif [ -e "$ETC/vigia-encendido" ]; then
  systemctl disable --now vintage-vigia.timer
  rm -f "$ETC/vigia-encendido"
  anotar vigia apagado
fi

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

if [ "$(cat "$ESTADO/keepalive" 2>/dev/null || true)" != "$VERSION" ]; then
  # Se anota antes de correr: si falla, no se insiste cada diez minutos.
  echo "$VERSION" > "$ESTADO/keepalive"
  rm -f "$ESTADO/keepalive-bien"
  rc=0
  paso keepalive token_vigente 1500 || rc=$?
  case "$rc" in
    0) echo "$VERSION" > "$ESTADO/keepalive-bien";;
    75) rm -f "$ESTADO/keepalive"; anotar sbs_keepalive esperando_turno;; # Otra corrida en esta máquina: se reintenta.
  esac
fi

[ "$PEDIDO" = si ] && [ ! -e "$ETC/sbs-encendido" ] || exit 0
[ "$(cat "$ESTADO/keepalive-bien" 2>/dev/null || true)" = "$VERSION" ] || exit 0
[ "$(cat "$ESTADO/prueba" 2>/dev/null || true)" != "$VERSION" ] || exit 0
rc=0
paso prueba prueba_lista 9000 || rc=$?
if [ "$rc" = 75 ]; then anotar sbs_prueba esperando_turno; exit 0; fi
echo "$VERSION" > "$ESTADO/prueba"
[ "$rc" = 0 ] || exit 0
touch "$ETC/sbs-encendido"
systemctl enable --now "${RELOJES[@]}"
anotar sbs encendido

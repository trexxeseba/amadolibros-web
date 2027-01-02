#!/usr/bin/env bash
# Cómo lee el servidor el repositorio: con su llave de sólo lectura si está cargada y GitHub la acepta, y si no, sin
# credencial, como siempre. Lo incluyen (con ".") seguir-version.sh y correr-sbs.sh antes de pedirle nada a GitHub.
# Con el repositorio público las dos formas andan; con el repositorio privado, sólo la de la llave.
#
#   elegir_lectura LLAVE DIRECCION
#     LLAVE      archivo con la parte privada de la llave (la crea servidor/llave-repo.sh; nunca sale del servidor)
#     DIRECCION  la dirección sin credencial que usa quien llama
#   lectura_anonima   deshace lo anterior: los pedidos que sigan van sin credencial
#
# Sin llave no cambia nada. Con llave, primero se la prueba con un pedido corto: si GitHub la acepta, los pedidos de git
# que sigan en este proceso van por SSH con ella; si no, tampoco cambia nada y se sigue leyendo sin credencial.
# El resultado queda en LECTURA_REPO: anonimo | con_credencial | anonimo_fallo_credencial.
# No muestra la llave, su huella ni dónde está.
LECTURA_REPO=anonimo
LECTURA_REPO_DESDE=

elegir_lectura() {
  local llave=$1 direccion=$2 destino hosts orden n
  LECTURA_REPO=anonimo
  [ -s "$llave" ] || return 0
  LECTURA_REPO=anonimo_fallo_credencial
  # Sólo se cambia una dirección de GitHub con forma conocida (VINTAGE_REPO_SSH la fija a mano en las pruebas).
  destino=${VINTAGE_REPO_SSH:-}
  if [ -z "$destino" ]; then
    [[ "$direccion" =~ ^https://github\.com/([A-Za-z0-9._-]+/[A-Za-z0-9._-]+)$ ]] || return 0
    destino=git@github.com:${BASH_REMATCH[1]}
  fi
  # Las llaves públicas de GitHub van fijas en el repositorio: el servidor no acepta otra máquina en su lugar.
  hosts=${VINTAGE_REPO_HOSTS:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/github-known-hosts}
  [ -r "$hosts" ] || return 0
  case "$llave$hosts" in *"'"*) return 0 ;; esac
  orden="ssh -F /dev/null -i '$llave' -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile='$hosts' -o GlobalKnownHostsFile=/dev/null -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4"
  GIT_SSH_COMMAND=$orden timeout -k 5 "${VINTAGE_LECTURA_ESPERA:-45}" git ls-remote --exit-code "$destino" HEAD >/dev/null 2>&1 || return 0
  n=${GIT_CONFIG_COUNT:-0}
  [[ "$n" =~ ^[0-9]+$ ]] || n=0
  LECTURA_REPO_DESDE=$n
  export GIT_CONFIG_COUNT=$((n + 2))
  export "GIT_CONFIG_KEY_$n=url.$destino.insteadOf" "GIT_CONFIG_VALUE_$n=$direccion"
  export "GIT_CONFIG_KEY_$((n + 1))=core.sshCommand" "GIT_CONFIG_VALUE_$((n + 1))=$orden"
  LECTURA_REPO=con_credencial
}

lectura_anonima() {
  [ -n "$LECTURA_REPO_DESDE" ] || return 0
  local n=$LECTURA_REPO_DESDE
  unset "GIT_CONFIG_KEY_$n" "GIT_CONFIG_VALUE_$n" "GIT_CONFIG_KEY_$((n + 1))" "GIT_CONFIG_VALUE_$((n + 1))"
  if [ "$n" = 0 ]; then unset GIT_CONFIG_COUNT; else export GIT_CONFIG_COUNT=$n; fi
  LECTURA_REPO_DESDE=
  LECTURA_REPO=anonimo_fallo_credencial
}

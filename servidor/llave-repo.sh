#!/usr/bin/env bash
# Llave de sólo lectura del repositorio, para que el servidor siga leyendo si el repositorio pasa a privado.
#   crear    crea la llave si no existe y muestra sólo su parte pública, que es la que se carga en GitHub como llave de
#            despliegue de sólo lectura. La parte privada nace acá y no sale del servidor.
#   probar   comprueba que GitHub acepta la llave, como root y como el usuario de los publicadores. Dice bien o qué falló.
#   quitar   borra la llave del servidor: vuelve a leer sin credencial, como antes.
#   estado   si la llave está cargada y cómo leyó el servidor la última vez.
# Lo maneja servidor/windows/5-llave-repo.ps1. No prende ni apaga nada, y nunca muestra la parte privada ni su huella.
# Mientras la llave no esté, o si GitHub no la acepta, el servidor lee sin credencial (servidor/lectura-repo.sh).
set -euo pipefail
umask 077
AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ETC=${VINTAGE_ETC:-/etc/vintage}
# La de root, para seguir la versión aprobada. /etc/vintage lo lee sólo root.
DIR=$ETC/repo-lectura
LLAVE=$DIR/llave
# La copia del usuario de los publicadores, para la subida de SBS: ese usuario no puede leer /etc/vintage.
COPIA=${VINTAGE_LLAVE_REPO_DIR:-/var/lib/vintage/repo-lectura}
USUARIO=${VINTAGE_USUARIO:-vintage}
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
LEYO=$(dirname "${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}")/lectura

case "${1:-}" in
  crear)
    mkdir -p "$DIR"
    chmod 700 "$DIR"
    if [ ! -s "$LLAVE" ]; then
      rm -f "$LLAVE" "$LLAVE.pub"
      ssh-keygen -q -t ed25519 -N '' -C amado-servidor-lectura -f "$LLAVE" >/dev/null
    fi
    [ -s "$LLAVE.pub" ] || ssh-keygen -y -f "$LLAVE" > "$LLAVE.pub"
    chmod 600 "$LLAVE"
    mkdir -p "$COPIA"
    cp -f "$LLAVE" "$COPIA/llave"
    chmod 700 "$COPIA"
    chmod 600 "$COPIA/llave"
    chown -R "$USUARIO:$USUARIO" "$COPIA"
    # Sólo el tipo y la parte pública, sin el comentario.
    cut -d' ' -f1,2 "$LLAVE.pub"
    ;;
  probar)
    [ -s "$LLAVE" ] && [ -s "$COPIA/llave" ] || { echo "sin_llave"; exit 1; }
    DIRECCION=$(git -C "$REPO" remote get-url origin 2>/dev/null || echo https://github.com/trexxeseba/amadolibros-web.git)
    # Cada prueba va en su propio proceso: no deja nada cambiado en éste.
    COMO_ROOT=$(. "$AQUI/lectura-repo.sh"; elegir_lectura "$LLAVE" "$DIRECCION"; echo "$LECTURA_REPO")
    [ "$COMO_ROOT" = con_credencial ] || { echo "falla_root"; exit 1; }
    # shellcheck disable=SC2016
    COMO_USUARIO=$(runuser -u "$USUARIO" -- env "HOME=$(dirname "$COPIA")" bash -c '. "$1"; elegir_lectura "$2" "$3"; echo "$LECTURA_REPO"' prueba "$AQUI/lectura-repo.sh" "$COPIA/llave" "$DIRECCION" 2>/dev/null) || COMO_USUARIO=no_corre
    [ "$COMO_USUARIO" = con_credencial ] || { echo "falla_usuario"; exit 1; }
    echo "bien"
    ;;
  quitar)
    rm -rf "${DIR:?}" "${COPIA:?}"
    echo "quitada"
    ;;
  estado)
    echo "llave: $([ -s "$LLAVE" ] && [ -s "$COPIA/llave" ] && echo cargada || echo falta)"
    echo "lectura: $(grep -xE 'anonimo|con_credencial|anonimo_fallo_credencial' "$LEYO" 2>/dev/null || echo sin_dato)"
    ;;
  *)
    echo "Uso: llave-repo.sh crear|probar|quitar|estado"; exit 2
    ;;
esac

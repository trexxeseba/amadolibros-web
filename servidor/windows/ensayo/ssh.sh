#!/usr/bin/env bash
# ssh de mentira: corre el script del repositorio que le pidan (cargar-llave.sh, recibir-claves.sh o llave-repo.sh) sobre una
# carpeta de prueba. Para llave-repo.sh, "GitHub" es este mismo repositorio, leído por el ssh de mentira de programas/.
D=$(cd "$(dirname "$0")" && pwd)
orden="${*: -1}"; orden="${orden##* }"
echo "Warning: aviso de ssh" >&2
guion=cargar-llave.sh; case "$*" in *recibir-claves.sh*) guion=recibir-claves.sh ;; *llave-repo.sh*) guion=llave-repo.sh ;; esac
# Git para Windows convierte lo que parece una ruta: el nombre del candado no lo es.
export MSYS2_ARG_CONV_EXCL=/CN=
mkdir -p "$ENSAYO/etc"
PATH="$D/programas:$PATH" VINTAGE_ETC="$ENSAYO/etc" VINTAGE_LLAVE_INTENTOS=2 VINTAGE_LLAVE_PAUSA=0 \
  VINTAGE_LLAVE_REPO_DIR="$ENSAYO/copia" VINTAGE_REPO_SERVIDOR="$D/../../.." VINTAGE_VERSION_MARCA="$ENSAYO/estado/instalada" \
  VINTAGE_REPO_SSH=git@github.com:trexxeseba/amadolibros-web.git bash "$D/../../$guion" "$orden"

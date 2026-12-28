#!/usr/bin/env bash
# ssh de mentira: corre el script del repositorio que le pidan (cargar-llave.sh o recibir-claves.sh) sobre una carpeta de prueba.
D=$(cd "$(dirname "$0")" && pwd)
orden="${*: -1}"; orden="${orden##* }"
echo "Warning: aviso de ssh" >&2
guion=cargar-llave.sh; case "$*" in *recibir-claves.sh*) guion=recibir-claves.sh ;; esac
# Git para Windows convierte lo que parece una ruta: el nombre del candado no lo es.
export MSYS2_ARG_CONV_EXCL=/CN=
mkdir -p "$ENSAYO/etc"
PATH="$D/programas:$PATH" VINTAGE_ETC="$ENSAYO/etc" VINTAGE_LLAVE_INTENTOS=2 VINTAGE_LLAVE_PAUSA=0 bash "$D/../../$guion" "$orden"

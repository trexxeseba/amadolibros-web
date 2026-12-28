#!/usr/bin/env bash
# ssh de mentira: corre el cargar-llave.sh del repositorio sobre una carpeta de prueba.
D=$(cd "$(dirname "$0")" && pwd)
orden="${*: -1}"; orden="${orden##* }"
echo "Warning: aviso de ssh" >&2
mkdir -p "$ENSAYO/etc"
PATH="$D/programas:$PATH" VINTAGE_ETC="$ENSAYO/etc" VINTAGE_LLAVE_INTENTOS=2 VINTAGE_LLAVE_PAUSA=0 bash "$D/../../cargar-llave.sh" "$orden"

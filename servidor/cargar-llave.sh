#!/usr/bin/env bash
# Carga de la llave de librerías, del lado del servidor. Lo llama servidor/windows/2-llave-librerias.ps1 por SSH.
#   listo      ¿el servidor está en condiciones de recibirla?
#   preparar   recibe la llave nueva por la entrada y la deja aparte. La que está en uso no se toca.
#   activar    prueba la llave nueva contra el acceso, desde acá, y recién si la reconoce pasa a ser la que se usa y
#              prende el lector. Prendido no quiere decir leyendo: lee sólo las tiendas de scripts/librerias/corre-en.mjs.
#   descartar  borra la llave nueva que quedó aparte.
# Nunca muestra la llave ni la pone en los argumentos de otro programa.
set -euo pipefail
umask 077
DIR=${VINTAGE_ETC:-/etc/vintage}
APARTE=$DIR/.librerias-nueva
FINAL=$DIR/librerias.secret
INTENTOS=${VINTAGE_LLAVE_INTENTOS:-12}
PAUSA=${VINTAGE_LLAVE_PAUSA:-5}

case "${1:-}" in
  listo)
    id vintage >/dev/null 2>&1 && [ -d "$DIR" ] && command -v jq >/dev/null && command -v curl >/dev/null || { echo "falta_instalar"; exit 1; }
    echo "listo"
    ;;
  preparar)
    T=$(mktemp "$DIR/.librerias-XXXXXX")
    trap 'rm -f "$T"' EXIT
    # Windows manda saltos de línea propios y uno de más al final.
    tr -d '\r' | sed '/^$/d' > "$T"
    # Exactamente dos líneas y con la forma justa: un envío cortado o con letras de más no se acepta.
    if [ "$(wc -l < "$T")" != 2 ] \
      || ! grep -Eqx 'LIBRERIAS_URL=https://amado-librerias\.[a-z0-9-]+\.workers\.dev' "$T" \
      || ! grep -Eqx 'LIBRERIAS_TOKEN=[0-9a-f]{64}' "$T"; then
      echo "llave_mal_recibida"; exit 1
    fi
    mv -f "$T" "$APARTE"
    echo "preparada"
    ;;
  activar)
    [ -f "$APARTE" ] || { echo "sin_llave_preparada"; exit 1; }
    trap 'rm -f "$APARTE"' EXIT
    URL=$(sed -n 's/^LIBRERIAS_URL=//p' "$APARTE")
    LLAVE=$(sed -n 's/^LIBRERIAS_TOKEN=//p' "$APARTE")
    for ((i = 1; i <= INTENTOS; i++)); do
      # La llave va por la entrada de curl. Sin -L: nunca sigue una redirección a otro sitio.
      R=$(printf 'header = "Authorization: Bearer %s"\n' "$LLAVE" \
        | curl -sS -m 20 --proto '=https' -K - -H 'Content-Type: application/json' -d '{"op":"resumen","args":{"fuente":"gestalt"}}' "$URL/op" 2>/dev/null || true)
      if [ "$(jq -r '.ok' <<<"$R" 2>/dev/null || true)" = true ]; then
        chown root:vintage "$APARTE"
        chmod 640 "$APARTE"
        mv -f "$APARTE" "$FINAL"
        touch "$DIR/librerias-encendido"
        systemctl enable vintage-librerias.service >/dev/null 2>&1
        systemctl restart vintage-librerias.service
        echo "activada"; exit 0
      fi
      [ "$i" = "$INTENTOS" ] || sleep "$PAUSA"
    done
    echo "acceso_no_la_reconoce"; exit 1
    ;;
  descartar)
    rm -f "$APARTE"
    echo "descartada"
    ;;
  *)
    echo "Uso: cargar-llave.sh listo|preparar|activar|descartar"; exit 2
    ;;
esac

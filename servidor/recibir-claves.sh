#!/usr/bin/env bash
# Pase de las claves de los publicadores de GitHub al servidor, sin que nadie las vea.
#   abrir     crea un candado de un solo uso. Muestra la parte pública (sirve sólo para cerrar); la que abre no sale de acá.
#   recibir   recibe por la entrada las claves cerradas con ese candado, las guarda y destruye el candado.
#   cancelar  destruye el candado sin tocar las claves que haya.
# Las cierra .github/workflows/pasar-claves-servidor.yml. Lo maneja servidor/windows/4-claves-publicadores.ps1.
# No prende ningún publicador y no muestra ninguna clave: si algo falta, dice sólo el nombre.
set -euo pipefail
umask 077
DIR=${VINTAGE_ETC:-/etc/vintage}
PASE=$DIR/.pase-claves
FINAL=$DIR/publicadores.secret
OBLIGATORIAS='["CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_ADMIN_API_TOKEN","SBS_EMAIL","SBS_PASSWORD","IP_RISK_LISTS_TOKEN","RESEND_API_KEY","PRECIO_GANADOR_EMAIL_TO"]'
PERMITIDAS='["CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_ADMIN_API_TOKEN","CLOUDFLARE_API_TOKEN","SBS_EMAIL","SBS_PASSWORD","IP_RISK_LISTS_TOKEN","RESEND_API_KEY","PRECIO_GANADOR_EMAIL_TO"]'

case "${1:-}" in
  abrir)
    rm -rf "${PASE:?}"
    mkdir "$PASE"
    openssl req -x509 -newkey rsa:4096 -nodes -days 1 -subj /CN=pase-claves -keyout "$PASE/abre" -out "$PASE/cierra" 2>/dev/null
    base64 -w0 "$PASE/cierra"; echo
    ;;
  recibir)
    [ -f "$PASE/abre" ] || { echo "sin_candado"; exit 1; }
    # Un candado vale una hora.
    [ -n "$(find "$PASE/abre" -mmin -60)" ] || { rm -rf "${PASE:?}"; echo "candado_vencido"; exit 1; }
    T=$(mktemp "$DIR/.publicadores-XXXXXX")
    trap 'rm -f "$T"' EXIT
    # Abierto queda sólo en memoria. Si llegó cortado o tocado, no abre.
    CLARO=$(tr -d '\r\n ' | base64 -d 2>/dev/null | openssl cms -decrypt -binary -inform DER -recip "$PASE/cierra" -inkey "$PASE/abre" 2>/dev/null) || { echo "no_abre"; exit 1; }
    # Los nombres tienen que ser los esperados, y los valores no pueden traer comilla simple ni saltos de línea: van
    # entre comillas simples en un archivo que lee systemd.
    MAL=$(jq -r --argjson o "$OBLIGATORIAS" --argjson p "$PERMITIDAS" '. as $c
      | ([$o[] | select(($c[.] // "") == "") | "falta:" + .]
       + [$c | keys[] | select(. as $k | $p | index($k) == null) | "sobra:" + gsub("[^A-Za-z0-9_]"; "")]
       + [$c | to_entries[] | select((.value | type) != "string" or (.value | explode | any(. < 32 or . == 39 or . == 127))) | "forma:" + (.key | gsub("[^A-Za-z0-9_]"; ""))])
      | join(" ")' <<<"$CLARO" 2>/dev/null) || { echo "no_abre"; exit 1; }
    [ -z "$MAL" ] || { echo "$MAL"; exit 1; }
    {
      echo "# Cargado con servidor/recibir-claves.sh. No editar a mano: se vuelve a pasar entero."
      echo "VINTAGE_REPO_URL=https://github.com/trexxeseba/amadolibros-web.git"
      jq -r 'to_entries[] | select(.value != "") | .key + "=\u0027" + .value + "\u0027"' <<<"$CLARO"
      echo "EN_RIESGO_MAILS=off"
      echo "VINTAGE_CIERRE_MAIL=off"
    } > "$T"
    chown root:root "$T"
    chmod 600 "$T"
    mv -f "$T" "$FINAL"
    rm -rf "${PASE:?}"
    echo "guardadas"
    ;;
  cancelar)
    rm -rf "${PASE:?}"
    echo "cancelado"
    ;;
  *)
    echo "Uso: recibir-claves.sh abrir|recibir|cancelar"; exit 2
    ;;
esac

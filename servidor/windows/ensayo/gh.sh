#!/usr/bin/env bash
# gh de mentira: cierra claves ficticias con el mismo comando del workflow y las devuelve como lo haría GitHub.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd)
export PATH="$D/programas:$PATH" RUNNER_TEMP="$ENSAYO"
dato() { local p=$1 a; shift; for a in "$@"; do case "$a" in "$p="*) printf '%s' "${a#"$p="}";; esac; done; }
# El valor que sigue a --title.
titulo() { while [ $# -gt 1 ]; do if [ "$1" = --title ]; then printf '%s' "$2"; return; fi; shift; done; }
case "$*" in
  "auth status"*) echo "aviso de gh" >&2 ;;
  "workflow run"*)
    dato pase "$@" > "$ENSAYO/pase"
    dato candado "$@" | base64 -d > "$ENSAYO/cierra"
    export CLOUDFLARE_ACCOUNT_ID=cuenta CLOUDFLARE_ADMIN_API_TOKEN=ficticio-admin CLOUDFLARE_API_TOKEN=ficticio-api SBS_EMAIL=a@b.c \
      SBS_PASSWORD='P#$ "ficticia"=1' IP_RISK_LISTS_TOKEN=ficticio-ip RESEND_API_KEY=$'ficticio-mail\n' PRECIO_GANADOR_EMAIL_TO=x@y.z
    eval "$(tr -d '\r' < "$D/../../../.github/workflows/pasar-claves-servidor.yml" | sed -n '/^ *jq -n /,/claves-cerradas.txt"$/p')"
    ;;
  "run list"*) echo "[{\"databaseId\":77,\"displayTitle\":\"Pasar claves al servidor $(cat "$ENSAYO/pase")\",\"status\":\"completed\",\"conclusion\":\"success\"},{\"databaseId\":76,\"displayTitle\":\"otro\",\"status\":\"completed\",\"conclusion\":\"failure\"}]" ;;
  "run download 77 "*) mkdir -p "${*: -1}"; cp "$ENSAYO/claves-cerradas.txt" "${*: -1}/" ;;
  *DELETE*artifacts/55) echo borrado > "$ENSAYO/borrado" ;;
  *runs/77/artifacts*) echo 55 ;;
  # Llaves de despliegue (paso 5). Arranca con una llave ajena (7) y una vieja con el nombre del paso (8).
  "repo deploy-key list"*) cat "$ENSAYO/llaves-github.json" 2>/dev/null || echo '[{"id":7,"key":"ssh-ed25519 AAAAajena","title":"otra-cosa","readOnly":false},{"id":8,"key":"ssh-ed25519 AAAAvieja","title":"amado-servidor-lectura","readOnly":true}]' ;;
  "repo deploy-key add "*)
    case " $* " in *" --allow-write "*|*" -w "*) echo "el paso 5 no puede pedir escritura" >&2; exit 1 ;; esac
    echo "[{\"id\":7,\"key\":\"ssh-ed25519 AAAAajena\",\"title\":\"otra-cosa\",\"readOnly\":false},{\"id\":9,\"key\":\"$(tr -d '\r\n' < "$4")\",\"title\":\"$(titulo "$@")\",\"readOnly\":true}]" > "$ENSAYO/llaves-github.json"
    echo "$PWD/$4" > "$ENSAYO/archivo-publica" ;;
  "repo deploy-key delete 8 "*|"repo deploy-key delete 9 "*)
    echo borrada >> "$ENSAYO/borrada-$4"
    echo '[{"id":7,"key":"ssh-ed25519 AAAAajena","title":"otra-cosa","readOnly":false}]' > "$ENSAYO/llaves-github.json" ;;
  *) echo "pedido inesperado: $*" >&2; exit 1 ;;
esac

#!/usr/bin/env bash
# gh de mentira: cierra claves ficticias con el mismo comando del workflow y las devuelve como lo haría GitHub.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd)
export PATH="$D/programas:$PATH" RUNNER_TEMP="$ENSAYO"
dato() { local p=$1 a; shift; for a in "$@"; do case "$a" in "$p="*) printf '%s' "${a#"$p="}";; esac; done; }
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
  *) echo "pedido inesperado: $*" >&2; exit 1 ;;
esac

#!/usr/bin/env bash
# gh de mentira para el paso 6: da un código de registro ficticio y muestra el ejecutor como lo haría GitHub.
set -euo pipefail
echo "aviso de gh" >&2
case "$*" in
  "auth status"*) ;;
  "api -X POST repos/trexxeseba/amadolibros-web/actions/runners/registration-token") echo '{"token":"FICTICIO0123456789ABCDEFGHIJK","expires_at":"2030-01-01T00:00:00Z"}' ;;
  "api -X DELETE repos/trexxeseba/amadolibros-web/actions/runners/9"|"api -X DELETE repos/trexxeseba/amadolibros-web/actions/runners/10") echo "${*: -1}" >> "$ENSAYO/ejecutor-borrado" ;;
  "api repos/trexxeseba/amadolibros-web/actions/runners") echo '{"total_count":3,"runners":[{"id":8,"name":"otro","status":"offline"},{"id":9,"name":"amado-servidor-1","status":"online"},{"id":10,"name":"amado-servidor-2","status":"offline"}]}' ;;
  "api repos/trexxeseba/amadolibros-web") echo "{\"private\":${ENSAYO_PRIVADO:-true}}" ;;
  *) echo "pedido inesperado: $*" >&2; exit 1 ;;
esac

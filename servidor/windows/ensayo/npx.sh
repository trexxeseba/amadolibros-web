#!/usr/bin/env bash
# wrangler de mentira: avisa por el canal de errores como el real, y guarda la llave como la leería (sin espacios al final).
case "$*" in
  *whoami*) echo "aviso: version vieja" >&2; echo "You are logged in" ;;
  *"secret put"*) printf '%s' "$(tr -d '\r')" > "$ENSAYO/cloudflare" ;;
esac

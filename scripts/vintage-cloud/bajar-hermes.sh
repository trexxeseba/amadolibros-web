#!/usr/bin/env bash
# Baja publicadas-vintage.json (lo que ya publicó Hermes, rama hermes-datos) con la credencial de la corrida, así anda
# igual con el repositorio público o privado. Uso: GH_TOKEN=... bajar-hermes.sh <destino>
# Si no se pudo bajar o no es una lista válida, sale con error y no deja archivo: quien llama decide si corta o sigue.
set -euo pipefail
DESTINO=${1:?falta el destino}
: "${GH_TOKEN:?falta GH_TOKEN}"
REPO=${GITHUB_REPOSITORY:-trexxeseba/amadolibros-web}
rm -f "$DESTINO"
TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT
# La credencial va por la entrada de curl, no en sus argumentos.
printf 'header = "Authorization: Bearer %s"\n' "$GH_TOKEN" | curl -fsSL --retry 3 --retry-delay "${ESPERA:-10}" --retry-all-errors --max-time 120 -K - \
  -H 'Accept: application/vnd.github.raw' "${GITHUB_API_URL:-https://api.github.com}/repos/$REPO/contents/publicadas-vintage.json?ref=hermes-datos" -o "$TMP"
node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));if(!d||typeof d!=="object"||Array.isArray(d))process.exit(1)' "$TMP" 2>/dev/null || { echo "La lista de Hermes no es válida." >&2; exit 1; }
cp "$TMP" "$DESTINO"

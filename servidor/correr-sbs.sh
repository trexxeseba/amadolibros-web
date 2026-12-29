#!/usr/bin/env bash
# Una corrida del publicador de SBS en Amado Vintage, igual a la de .github/workflows/vintage-nube.yml.
# Lo llama systemd (vintage-sbs.service). Uso: correr-sbs.sh [publicar|fechas|prueba|keepalive]
set -euo pipefail
PEDIDA=${1:-publicar}
case "$PEDIDA" in publicar|fechas|prueba|keepalive) ;; *) echo "Acción desconocida: $PEDIDA"; exit 2;; esac
BASE=${VINTAGE_BASE:-/var/lib/vintage/sbs}
REPO=$BASE/repo
umask 077
mkdir -p "$BASE/motor"

# Una sola a la vez en esta máquina. Entre máquinas decide el candado de D1 (scripts/vintage-cloud/corridas.mjs).
exec 9>"$BASE/corrida.lock"
# La subida que encuentra otra en curso no es una falla; una comprobación sí tiene que saber que no corrió (75 = ocupado).
flock -n 9 || { echo "Ya hay una corrida en curso: no se lanza otra."; case "$PEDIDA" in keepalive|prueba) exit 75;; *) exit 0;; esac; }

faltan=()
for v in VINTAGE_REPO_URL CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_ADMIN_API_TOKEN IP_RISK_LISTS_TOKEN SBS_EMAIL SBS_PASSWORD; do
  [ -n "${!v:-}" ] || faltan+=("$v")
done
[ ${#faltan[@]} = 0 ] || { echo "Faltan variables: ${faltan[*]}"; exit 1; }

# Con la llave de sólo lectura cargada (servidor/llave-repo.sh) y aceptada por GitHub, todo lo que esta corrida le pida al
# repositorio va con ella: así sigue andando si el repositorio pasa a privado. Sin llave, o si la llave falla, lee sin
# credencial, como siempre. La copia de este usuario está en su propia carpeta: /etc/vintage lo lee sólo root.
AYUDA_LECTURA=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}/servidor/lectura-repo.sh
if [ -r "$AYUDA_LECTURA" ]; then
  # shellcheck source=servidor/lectura-repo.sh
  . "$AYUDA_LECTURA"
  elegir_lectura "${VINTAGE_LLAVE_REPO:-/var/lib/vintage/repo-lectura/llave}" "$VINTAGE_REPO_URL"
  [ "$LECTURA_REPO" = anonimo ] || echo "Lectura del repositorio: $LECTURA_REPO"
fi

TMP=$(mktemp -d "$BASE/tmp.XXXXXX")
al_salir() {
  if [ -n "${VINTAGE_RENEW_SECRET:-}" ]; then (cd "$REPO" && node scripts/vintage-cloud/key.mjs borrar >/dev/null 2>&1) || true; fi
  rm -rf "$TMP"
}
trap al_salir EXIT

# Siempre la versión aprobada que tiene instalada el servidor (seguir-version.sh), nunca lo recién mergeado en main.
# Si no está anotada o GitHub no contesta, se corta: no se publica con código de origen desconocido.
VERSION=$(cat "${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}" 2>/dev/null || true)
[[ "$VERSION" =~ ^[0-9a-f]{40}$ ]] || { echo "El servidor no tiene anotada una versión aprobada: no se corre nada."; exit 1; }
[ -d "$REPO/.git" ] || git clone -q --depth=1 "$VINTAGE_REPO_URL" "$REPO"
cd "$REPO"
if ! { git fetch -q --depth=1 origin "$VERSION" && git checkout -q --force --detach FETCH_HEAD; }; then
  echo "No se pudo traer la versión aprobada."; exit 1
fi
echo "Código: $(git rev-parse --short HEAD)"

# La conexión de SBS es una sola: pedir una nueva le saca la suya a quien esté publicando y le pausa la subida. La prueba y
# las fechas la piden sin tomar el candado, así que no corren mientras otro (GitHub, por ejemplo) lo tenga.
if [ "$PEDIDA" = prueba ] || [ "$PEDIDA" = fechas ]; then
  CANDADO=$(node --input-type=module -e "import {d1Client} from './scripts/vintage-cloud/d1.mjs';const r=await d1Client()('SELECT dueno FROM vintage_candado WHERE id=1 AND hasta>?',[Date.now()]);console.log(r.length?'ocupado':'libre');" 2>/dev/null) || CANDADO=sin_respuesta
  [ "$CANDADO" = libre ] || { echo "Hay una subida en curso en otro lado, o la base no contesta ($CANDADO): no se corre $PEDIDA."; exit 75; }
fi

ACCION=$PEDIDA
if [ "$PEDIDA" = publicar ]; then
  REAL=$(node -e "const c=require('./scripts/vintage-local/campaign.json');console.log(c.ejecutor==='nube'&&c.nube?.modo==='real'?'si':'no')")
  [ "$REAL" = si ] || ACCION=keepalive
fi

# Lo que ya publicó Hermes: sin esa lista no se publica.
if git fetch -q --depth=1 origin hermes-datos && git show FETCH_HEAD:publicadas-vintage.json > "$TMP/hermes-publicadas.json"; then
  export VINTAGE_HERMES_PUBLICADAS=$TMP/hermes-publicadas.json
elif [ "$ACCION" = publicar ]; then
  echo "No se pudo leer lo publicado por Hermes: no se publica nada en esta corrida."; exit 1
fi

# Clave de un solo uso para renovar el token. key.mjs la muestra en su salida (GitHub la enmascara, systemd no): se descarta.
: > "$TMP/clave"
GITHUB_ENV=$TMP/clave node scripts/vintage-cloud/key.mjs crear >/dev/null
VINTAGE_RENEW_SECRET=$(sed -n 's/^VINTAGE_RENEW_SECRET=//p' "$TMP/clave")
export VINTAGE_RENEW_SECRET
rm -f "$TMP/clave"
[ -n "$VINTAGE_RENEW_SECRET" ] || { echo "No se pudo crear la clave de corrida."; exit 1; }

rc=0
VINTAGE_RITMO=subida NODE_OPTIONS="--import=$REPO/scripts/vintage-cloud/ritmo-auto.mjs" \
  node --experimental-sqlite scripts/vintage-cloud/run.mjs --accion "$ACCION" --dir "$BASE/motor" --salida "$TMP/reporte" || rc=$?
AVISO=(--reporte "$TMP/reporte/reporte.json")
[ "$rc" = 0 ] || AVISO+=(--fallo)
node scripts/vintage-cloud/aviso.mjs "${AVISO[@]}" || true
# La conexión y la planilla del proveedor no quedan en el disco. La base del motor sí, para no rehacer el recorrido.
find "$BASE/motor" -maxdepth 1 -type f ! -name '*.sqlite' ! -name '*.sqlite-wal' ! -name '*.sqlite-shm' ! -name 'rate-limit-events.jsonl' -delete
exit "$rc"

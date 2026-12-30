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
# La subida espera su turno: de madrugada comparte el candado con las fechas (vintage-sbs-fechas, a los :07) y, si se iba
# apenas lo encontraba tomado, perdía la hora entera (pasó el 30/12 a las 04:29, 06:29 y 07:29 de Uruguay). Pasada la espera
# se va sin correr y sale con 75 (ocupado). Una comprobación no espera: tiene que saber que no corrió (75 también).
ESPERA_CANDADO=${VINTAGE_ESPERA_CANDADO:-2700}
[[ "$ESPERA_CANDADO" =~ ^[0-9]+$ ]] || ESPERA_CANDADO=2700
# La espera queda anotada en D1 (servidor_estado, clave sbs_candado: esperando, arranco, espera_agotada) para que la vigilancia
# (scripts/vintage-cloud/vigilancia.mjs) no tome por caída una subida que espera su turno, y sepa cuándo se rindió. Se anota con
# la copia del código sólo si ya es la versión aprobada y está intacta. Si no se puede anotar (sin copia, copia cambiada, sin variables, D1 sin contestar) la
# subida sigue igual: la vigilancia se queda con lo que ve en las corridas, como antes.
anotar_candado() {
  local v
  v=$(cat "${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}" 2>/dev/null || true)
  [[ "$v" =~ ^[0-9a-f]{40}$ ]] || return 0
  # La misma comprobación que hace la subida más abajo antes de correr código de la copia: es ese commit, nadie tocó sus archivos
  # y la copia está entera. Comparar sólo el commit dejaba correr un archivo cambiado a mano, con las claves en el ambiente.
  # Si la otra corrida está cambiando la copia en este momento, tampoco pasa: se omite la anotación y se espera igual.
  [ "$(git -C "$REPO" rev-parse -q --verify HEAD 2>/dev/null || true)" = "$v" ] || return 0
  git -C "$REPO" diff --quiet HEAD -- 2>/dev/null || return 0
  git -C "$REPO" fsck --connectivity-only >/dev/null 2>&1 || return 0
  (cd "$REPO" && timeout -k 5 "${VINTAGE_ANOTAR_ESPERA:-20}" node scripts/vintage-cloud/servidor-estado.mjs anotar sbs_candado "$1" "${v:0:7}") >/dev/null 2>&1 || true
}
case "$PEDIDA" in
  publicar)
    if ! flock -n 9; then
      echo "Hay otra corrida en curso: la subida espera hasta $ESPERA_CANDADO segundos."
      anotar_candado esperando
      # 75 = ocupado: la hora se perdió y systemd la muestra distinta de una subida que corrió. El mail lo manda la vigilancia.
      flock -w "$ESPERA_CANDADO" 9 || { echo "Sigue habiendo una corrida en curso: no se lanza otra. Espera agotada."; anotar_candado espera_agotada; exit 75; }
      echo "La otra corrida terminó: arranca la subida."
      anotar_candado arranco
    fi;;
  fechas) flock -n 9 || { echo "Ya hay una corrida en curso: no se lanza otra."; exit 0; };;
  *) flock -n 9 || { echo "Ya hay una corrida en curso: no se lanza otra."; exit 75; };;
esac
# Con el candado tomado no hay otra corrida: lo que quedó de una cortada (reinicio, corte de luz) no es de nadie. Su carpeta
# temporal se borra acá, porque la limpieza de salida de esa corrida no llegó a correr.
rm -rf "$BASE"/tmp.??????

faltan=()
for v in VINTAGE_REPO_URL CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_ADMIN_API_TOKEN IP_RISK_LISTS_TOKEN SBS_EMAIL SBS_PASSWORD; do
  [ -n "${!v:-}" ] || faltan+=("$v")
done
[ ${#faltan[@]} = 0 ] || { echo "Faltan variables: ${faltan[*]}"; exit 1; }

TMP=$(mktemp -d "$BASE/tmp.XXXXXX")
al_salir() {
  if [ -n "${VINTAGE_RENEW_SECRET:-}" ]; then (cd "$REPO" && node scripts/vintage-cloud/key.mjs borrar >/dev/null 2>&1) || true; fi
  rm -rf "$TMP"
}
trap al_salir EXIT

# Siempre la versión aprobada que tiene instalada el servidor (seguir-version.sh), nunca lo recién mergeado en main.
# Si no está anotada, o no está en esta máquina y GitHub no contesta, se corta: no se publica con código de origen desconocido.
VERSION=$(cat "${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}" 2>/dev/null || true)
[[ "$VERSION" =~ ^[0-9a-f]{40}$ ]] || { echo "El servidor no tiene anotada una versión aprobada: no se corre nada."; exit 1; }
# Todo pedido a GitHub tiene un máximo de espera: si no contesta a tiempo cuenta como caído, no deja la corrida colgada.
ESPERA_GIT=${VINTAGE_GIT_ESPERA:-90}
# La forma de leer el repositorio (servidor/lectura-repo.sh: con la llave de sólo lectura si está cargada, y si no sin
# credencial) se elige recién al primer pedido de red, una sola vez. Elegirla cuesta un pedido a GitHub: una corrida que
# no necesita la red no lo hace, y con GitHub caído no se queda esperando.
AYUDA_LECTURA=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}/servidor/lectura-repo.sh
LECTURA_ELEGIDA=
elegir_una_vez() {
  [ -z "$LECTURA_ELEGIDA" ] || return 0
  LECTURA_ELEGIDA=si
  [ -r "$AYUDA_LECTURA" ] || return 0
  # shellcheck source=/dev/null
  . "$AYUDA_LECTURA"
  elegir_lectura "${VINTAGE_LLAVE_REPO:-/var/lib/vintage/repo-lectura/llave}" "$VINTAGE_REPO_URL" || true
  [ "${LECTURA_REPO:-anonimo}" = anonimo ] || echo "Lectura del repositorio: $LECTURA_REPO"
}
traer() { elegir_una_vez; timeout -k 5 "$ESPERA_GIT" git "$@"; }
[ -d "$REPO/.git" ] || traer clone -q --depth=1 "$VINTAGE_REPO_URL" "$REPO"
cd "$REPO"
# Lo mismo con un candado de git que haya quedado de un corte: git no lo saca solo y con él puesto no se puede leer la lista de Hermes.
rm -f .git/index.lock .git/shallow.lock
# Si la copia local ya ES la versión aprobada y nadie tocó sus archivos, no se le pide nada a GitHub: git comprueba el contenido
# contra el identificador del commit, así que esa copia es exactamente el código aprobado. Con GitHub caído se sigue con ella.
# Cualquier otra cosa (otra versión, archivos cambiados, copia rota) se trae de nuevo; si no se puede, se corta.
if [ "$(git rev-parse -q --verify HEAD 2>/dev/null || true)" = "$VERSION" ] && git diff --quiet HEAD -- 2>/dev/null && git fsck --connectivity-only >/dev/null 2>&1; then
  echo "Versión aprobada ya instalada en esta máquina."
elif ! { traer fetch -q --depth=1 origin "$VERSION" && git checkout -q --force --detach FETCH_HEAD; }; then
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
SIN_LISTA=
if [ "$PEDIDA" = publicar ]; then
  REAL=$(node -e "const c=require('./scripts/vintage-local/campaign.json');console.log(c.ejecutor==='nube'&&c.nube?.modo==='real'?'si':'no')")
  [ "$REAL" = si ] || ACCION=keepalive
fi

# Lo que ya publicó Hermes: sin esa lista, recién leída, no se publica. Sólo la usa la subida (run.mjs, al llamar al motor):
# cuidar la sesión, la prueba y las fechas no la piden, así no dependen de GitHub.
if [ "$ACCION" = publicar ]; then
  if traer fetch -q --depth=1 origin hermes-datos && git show FETCH_HEAD:publicadas-vintage.json > "$TMP/hermes-publicadas.json"; then
    export VINTAGE_HERMES_PUBLICADAS=$TMP/hermes-publicadas.json
  else
    # Sin la lista no se publica, pero el token de Vintage se sigue cuidando (Precio Ganador lo necesita): la corrida baja a
    # mantenimiento, queda anotada como falla y avisa. Nunca sale como una subida que anduvo.
    echo "No se pudo leer lo publicado por Hermes: no se publica nada en esta corrida. Sólo se cuida el token."
    SIN_LISTA=si; ACCION=keepalive
  fi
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
if [ -n "$SIN_LISTA" ]; then
  # El reporte del mantenimiento no trae error: se le anota el motivo para que el aviso salga como falla de la subida.
  node -e "const fs=require('fs'),f=process.argv[1];let r={};try{r=JSON.parse(fs.readFileSync(f,'utf8'))}catch{};fs.mkdirSync(require('path').dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify({...r,error:r.error||'lista_hermes_no_disponible',fase:r.fase||'lista_hermes',token_cuidado:$([ "$rc" = 0 ] && echo true || echo false)}))" "$TMP/reporte/reporte.json" || true
  [ "$rc" != 0 ] || rc=1
fi
[ "$rc" = 0 ] || AVISO+=(--fallo)
node scripts/vintage-cloud/aviso.mjs "${AVISO[@]}" || true
if { [ "$ACCION" = publicar ] || [ -n "$SIN_LISTA" ]; } && [ -f scripts/vintage-cloud/servidor-estado.mjs ]; then
  node scripts/vintage-cloud/servidor-estado.mjs anotar sbs_lista_hermes "$([ -n "$SIN_LISTA" ] && echo no_se_pudo_leer || echo leida)" "$(git rev-parse --short HEAD)" >/dev/null 2>&1 || true
fi
# La conexión y la planilla del proveedor no quedan en el disco. La base del motor sí, para no rehacer el recorrido.
find "$BASE/motor" -maxdepth 1 -type f ! -name '*.sqlite' ! -name '*.sqlite-wal' ! -name '*.sqlite-shm' ! -name 'rate-limit-events.jsonl' -delete
exit "$rc"

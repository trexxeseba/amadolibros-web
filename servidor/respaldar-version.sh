#!/usr/bin/env bash
# Respaldo de la versión aprobada que quedó instalada, fuera de GitHub. Lo llama seguir-version.sh, como root, después
# de cada instalación que terminó bien y en cada revisión (si ya está hecho sale sin hacer nada; lo que falló se
# reintenta a la hora). Nunca frena la instalación: quien lo llama ignora su resultado.
#
# El paquete es un "git bundle" con ese commit exacto y nada más: sólo archivos que están en el repositorio. Lo que no
# está en git (claves de /etc/vintage, archivos sueltos en la carpeta) no puede entrar. Además, si el árbol trae un
# archivo con nombre de credencial, el paquete no se arma.
# Queda en /var/lib/vintage-respaldo/<commit>.bundle con su suma al lado (<commit>.bundle.sha256), se conservan las
# últimas 5 versiones, y si servidor/respaldo-externo nombra un bucket de R2 también se sube ahí y se comprueba.
# El resultado se anota en D1 (servidor_estado, clave respaldo_version): sólo estados, nunca claves.
#   respaldar-version.sh                      (todo lo de arriba)
#   respaldar-version.sh subir BUCKET COMMIT  (uso interno: corre con el usuario de los publicadores)
set -euo pipefail
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
DIR=${VINTAGE_RESPALDO_DIR:-/var/lib/vintage-respaldo}
ETC=${VINTAGE_ETC:-/etc/vintage}
CUANTAS=${VINTAGE_RESPALDO_CUANTAS:-5}
LIBRE_MIN_MB=${VINTAGE_RESPALDO_LIBRE_MIN_MB:-2048}
REINTENTO_SEG=${VINTAGE_RESPALDO_REINTENTO_SEG:-3600}
API=${VINTAGE_RESPALDO_API:-https://api.cloudflare.com/client/v4}
PREFIJO=servidor-version
# Nombres que nunca van en un paquete (los .example son plantillas sin valores y sí van).
PROHIBIDOS='(^|/)(\.env(\.[^/]*)?|\.dev\.vars|[^/]*\.secret)$|(^|/)(credenciales|credentials|\.ssh)/'
[[ "$CUANTAS" =~ ^[1-9][0-9]?$ ]] || CUANTAS=5

# --- Copia externa (R2 por la API de Cloudflare, con la misma credencial que el servidor ya usa para D1) ---
if [ "${1:-}" = subir ]; then
  BUCKET=${2:-}; V=${3:-}
  [[ "$BUCKET" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] && [[ "$V" =~ ^[0-9a-f]{40}$ ]] || { echo valor_invalido; exit 2; }
  [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || { echo sin_credenciales; exit 1; }
  T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
  URL="$API/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets/$BUCKET/objects/$PREFIJO"
  ultimo=sin_credenciales
  for token in "${CLOUDFLARE_ADMIN_API_TOKEN:-}" "${CLOUDFLARE_API_TOKEN:-}"; do
    [ -n "$token" ] || continue
    # La credencial va en un archivo que sólo lee este usuario, nunca en la línea del comando.
    (umask 077; printf 'Authorization: Bearer %s\n' "$token" > "$T/cabecera")
    ultimo=bien
    for f in "$V.bundle" "$V.bundle.sha256" restaurar-version.sh; do
      [ -s "$DIR/$f" ] || continue
      codigo=$(curl -sS --max-time 150 -o /dev/null -w '%{http_code}' -X PUT -H @"$T/cabecera" \
        -H 'Content-Type: application/octet-stream' -T "$DIR/$f" "$URL/$f" 2>/dev/null) || codigo=000
      [[ "$codigo" =~ ^2[0-9][0-9]$ ]] || { ultimo="http_$codigo"; break; }
    done
    [ "$ultimo" = bien ] || continue
    # Subido no alcanza: se baja de nuevo y tiene que dar la misma suma.
    codigo=$(curl -sS --max-time 150 -o "$T/vuelta" -w '%{http_code}' -H @"$T/cabecera" "$URL/$V.bundle" 2>/dev/null) || codigo=000
    if ! [[ "$codigo" =~ ^2[0-9][0-9]$ ]]; then ultimo="http_$codigo"; continue; fi
    if [ "$(sha256sum < "$T/vuelta" | cut -d' ' -f1)" = "$(cut -d' ' -f1 "$DIR/$V.bundle.sha256")" ]; then echo bien; exit 0; fi
    ultimo=no_coincide; break
  done
  echo "$ultimo"; exit 1
fi

# --- Respaldo ---
VERSION=$(cat "$MARCA" 2>/dev/null || true)
# Instalación a medias o sin versión anotada: no hay nada aprobado que respaldar todavía.
[[ "$VERSION" =~ ^[0-9a-f]{40}$ ]] && [ "$VERSION" = "$(git -C "$REPO" rev-parse HEAD 2>/dev/null || true)" ] || exit 0
PAQUETE=$DIR/$VERSION.bundle
# Destino externo: la primera línea que no es comentario de servidor/respaldo-externo. Vacío = apagado.
BUCKET=$(grep -vE '^[[:space:]]*(#|$)' "$REPO/servidor/respaldo-externo" 2>/dev/null | head -1 | tr -d '[:space:]' || true)
[ -z "$BUCKET" ] || [[ "$BUCKET" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] || BUCKET=invalido

local_listo() { [ -s "$PAQUETE" ] && [ -s "$PAQUETE.sha256" ] && [ "$(tail -n 1 "$DIR/versiones" 2>/dev/null | cut -d' ' -f1)" = "$VERSION" ]; }
externo_listo() { [ -z "$BUCKET" ] || [ "$(cat "$DIR/$VERSION.externo" 2>/dev/null || true)" = "$BUCKET" ]; }
resultado() {
  if ! local_listo; then echo "fallo ${MOTIVO:-paquete}"
  elif [ -z "$BUCKET" ]; then echo "bien local externo_apagado"
  elif externo_listo; then echo "bien local externo"
  else echo "fallo_externo ${MOTIVO:-sin_subir}"; fi
}
MOTIVO=
# Todo hecho y anotado: no hay nada que hacer (es el caso de casi todas las revisiones, cada 5 minutos).
if local_listo && externo_listo && [ "$(cat "$DIR/anotado" 2>/dev/null || true)" = "$VERSION $(resultado)" ]; then exit 0; fi
# Algo quedó pendiente de esta misma versión: se reintenta recién a la hora, no en cada revisión.
if [ "$(cat "$DIR/intento" 2>/dev/null || true)" = "$VERSION" ] && [ $(( $(date +%s) - $(stat -c %Y "$DIR/intento") )) -lt "$REINTENTO_SEG" ]; then exit 0; fi

# Todo lo que usa claves corre con el usuario de los publicadores, igual que en estrenar-sbs.sh.
como_vintage() {
  systemd-run --quiet --wait --pipe --collect -p User=vintage -p Group=vintage -p "EnvironmentFile=$ETC/publicadores.secret" \
    -p MemoryMax=300M -p "RuntimeMaxSec=$1" -p NoNewPrivileges=yes -p PrivateTmp=yes -p ProtectSystem=strict -p ProtectHome=yes \
    "${@:2}"
}
anotar() {
  local valor
  valor=$(resultado)
  echo "Respaldo de la versión ${VERSION:0:7}: $valor"
  [ "$(cat "$DIR/anotado" 2>/dev/null || true)" != "$VERSION $valor" ] || return 0
  if como_vintage 60 /usr/local/bin/node "$REPO/scripts/vintage-cloud/servidor-estado.mjs" anotar respaldo_version "$valor" "${VERSION:0:7}" >/dev/null 2>&1; then
    echo "$VERSION $valor" > "$DIR/anotado" 2>/dev/null || true
  fi
}
armar() {
  local libre t suma
  install -d -m 755 "$DIR" || { MOTIVO=sin_carpeta; return 1; }
  echo "$VERSION" > "$DIR/intento" || { MOTIVO=sin_carpeta; return 1; }
  if local_listo; then return 0; fi
  libre=$(df -Pm "$DIR" | awk 'NR==2{print $4}') || libre=0
  [ "${libre:-0}" -ge "$LIBRE_MIN_MB" ] || { MOTIVO=poco_disco; return 1; }
  if git -C "$REPO" ls-tree -r --name-only "$VERSION" | grep -E "$PROHIBIDOS" | grep -qv '\.example$'; then MOTIVO=nombre_de_credencial_en_el_arbol; return 1; fi
  rm -rf "$DIR"/.armando.*
  t=$(mktemp -d "$DIR/.armando.XXXXXX") || { MOTIVO=sin_carpeta; return 1; }
  # Un repositorio de paso que mira los objetos del instalado y corta la historia en ese commit: el paquete lleva esa
  # versión completa y ninguna otra, tenga el servidor la historia que tenga.
  {
    git init -q --bare "$t/g" &&
    git -C "$REPO" rev-parse --path-format=absolute --git-path objects > "$t/g/objects/info/alternates" &&
    echo "$VERSION" > "$t/g/shallow" &&
    git -C "$t/g" update-ref refs/heads/aprobada "$VERSION" &&
    git -C "$t/g" bundle create -q "$t/v.bundle" refs/heads/aprobada &&
    [ "$(git -C "$t/g" bundle list-heads "$t/v.bundle")" = "$VERSION refs/heads/aprobada" ] &&
    git -C "$t/g" bundle verify -q "$t/v.bundle"
  } >/dev/null 2>&1 || { rm -rf "$t"; MOTIVO=paquete; return 1; }
  suma=$(sha256sum < "$t/v.bundle" | cut -d' ' -f1)
  chmod 644 "$t/v.bundle"
  # La suma se escribe al final: un paquete sin su suma al lado no cuenta como hecho.
  { mv "$t/v.bundle" "$PAQUETE" && echo "$suma  $VERSION.bundle" > "$PAQUETE.sha256"; } || { rm -rf "$t"; MOTIVO=sin_espacio; return 1; }
  rm -rf "$t"
  # El restaurador va al lado de los paquetes: sirve aunque /opt ya no exista.
  install -m 755 "$REPO/servidor/restaurar-version.sh" "$DIR/restaurar-version.sh" 2>/dev/null || true
  # Lista de versiones buenas, de la más vieja a la más nueva. Se conservan las últimas $CUANTAS; el resto se borra.
  { grep -v "^$VERSION " "$DIR/versiones" 2>/dev/null || true; echo "$VERSION $(date -u +%Y-%m-%dT%H:%M:%SZ) $suma"; } | tail -n "$CUANTAS" > "$DIR/versiones.nueva"
  mv "$DIR/versiones.nueva" "$DIR/versiones"
  for f in "$DIR"/*.bundle; do
    v=$(basename "$f" .bundle)
    grep -q "^$v " "$DIR/versiones" || rm -f "$f" "$f.sha256" "$DIR/$v.externo"
  done
}
subir() {
  local salida
  [ "$BUCKET" != invalido ] || { MOTIVO=bucket_invalido; return 1; }
  salida=$(como_vintage 480 /usr/bin/env "VINTAGE_RESPALDO_DIR=$DIR" "VINTAGE_RESPALDO_API=$API" /bin/bash "$REPO/servidor/respaldar-version.sh" subir "$BUCKET" "$VERSION" 2>/dev/null | tail -n 1) || true
  if [ "$salida" = bien ]; then echo "$BUCKET" > "$DIR/$VERSION.externo"; return 0; fi
  [[ "$salida" =~ ^[a-z0-9_]{1,40}$ ]] && MOTIVO=$salida || MOTIVO=sin_respuesta
  return 1
}

rc=0
if ! armar; then rc=1
elif ! externo_listo && ! subir; then rc=1; fi
anotar || true
exit "$rc"

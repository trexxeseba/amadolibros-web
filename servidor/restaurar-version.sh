#!/usr/bin/env bash
# Restaura la versión aprobada desde un paquete de respaldar-version.sh, sin GitHub. No necesita el repositorio: una
# copia de este archivo queda al lado de los paquetes (/var/lib/vintage-respaldo) y otra en la copia externa.
#   restaurar-version.sh <paquete.bundle | commit> [--destino CARPETA] [--pisar] [--sha256 SUMA] [--externo BUCKET]
# - Con un commit busca el paquete en /var/lib/vintage-respaldo. Con --externo BUCKET lo baja de R2 (necesita
#   CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_ADMIN_API_TOKEN o CLOUDFLARE_API_TOKEN en el entorno, y el commit completo).
# - Antes de tocar nada comprueba la suma sha256 del paquete (contra --sha256, o contra el archivo .sha256 que lo
#   acompaña). Si no coincide, o no hay con qué comparar, no hace nada.
# - Si la carpeta de destino ya tiene algo, no la toca salvo que se pase --pisar; con --pisar la carpeta anterior no se
#   borra: queda al lado como <carpeta>.anterior-<fecha>.
# - Deja el código en ese commit exacto (git lo comprueba contra el identificador). No instala, no enciende nada y no
#   cambia la versión anotada: eso se hace después, a mano, con los pasos que muestra al terminar.
set -euo pipefail
DIR=${VINTAGE_RESPALDO_DIR:-/var/lib/vintage-respaldo}
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
API=${VINTAGE_RESPALDO_API:-https://api.cloudflare.com/client/v4}
ORIGEN_GIT=${VINTAGE_REPO_URL:-https://github.com/trexxeseba/amadolibros-web.git}
PREFIJO=servidor-version
DESTINO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
QUE=; PISAR=no; SUMA=; BUCKET=
uso() { sed -n '2,4p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 2; }
while [ $# -gt 0 ]; do
  case "$1" in
    --destino) DESTINO=${2:-}; shift 2 || uso;;
    --pisar) PISAR=si; shift;;
    --sha256) SUMA=${2:-}; shift 2 || uso;;
    --externo) BUCKET=${2:-}; shift 2 || uso;;
    -*) uso;;
    *) [ -z "$QUE" ] || uso; QUE=$1; shift;;
  esac
done
[ -n "$QUE" ] && [ -n "$DESTINO" ] || uso
TMP=; NUEVA=
trap 'rm -rf "$TMP" "$NUEVA"' EXIT

# 1. Encontrar el paquete.
if [ -n "$BUCKET" ]; then
  [[ "$BUCKET" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] && [[ "$QUE" =~ ^[0-9a-f]{40}$ ]] || { echo "Con --externo va el nombre del bucket y el commit completo (40 caracteres)."; exit 2; }
  [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || { echo "Falta CLOUDFLARE_ACCOUNT_ID."; exit 1; }
  TMP=$(mktemp -d)
  bajado=no
  for token in "${CLOUDFLARE_ADMIN_API_TOKEN:-}" "${CLOUDFLARE_API_TOKEN:-}"; do
    [ -n "$token" ] || continue
    (umask 077; printf 'Authorization: Bearer %s\n' "$token" > "$TMP/cabecera")
    bajado=si
    for f in "$QUE.bundle" "$QUE.bundle.sha256"; do
      codigo=$(curl -sS --max-time 150 -o "$TMP/$f" -w '%{http_code}' -H @"$TMP/cabecera" \
        "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets/$BUCKET/objects/$PREFIJO/$f" 2>/dev/null) || codigo=000
      [[ "$codigo" =~ ^2[0-9][0-9]$ ]] || { bajado=no; echo "No se pudo bajar $f (respuesta $codigo)."; break; }
    done
    rm -f "$TMP/cabecera"
    [ "$bajado" = no ] || break
  done
  [ "$bajado" = si ] || { echo "No se pudo bajar el paquete de la copia externa. No se tocó nada."; exit 1; }
  PAQUETE=$TMP/$QUE.bundle
elif [ -f "$QUE" ]; then
  PAQUETE=$QUE
elif [[ "$QUE" =~ ^[0-9a-f]{7,40}$ ]]; then
  mapfile -t hallados < <(ls "$DIR/$QUE"*.bundle 2>/dev/null || true)
  [ ${#hallados[@]} = 1 ] || { echo "En $DIR hay ${#hallados[@]} paquetes que empiezan con $QUE: tiene que ser uno solo. No se tocó nada."; exit 1; }
  PAQUETE=${hallados[0]}
else
  echo "No existe el paquete $QUE. No se tocó nada."; exit 1
fi

# 2. La suma, antes de tocar nada.
if [ -z "$SUMA" ]; then
  [ -s "$PAQUETE.sha256" ] || { echo "No hay con qué comprobar el paquete: falta $PAQUETE.sha256 (o pasar --sha256). No se tocó nada."; exit 3; }
  SUMA=$(cut -d' ' -f1 "$PAQUETE.sha256")
fi
[[ "$SUMA" =~ ^[0-9a-f]{64}$ ]] || { echo "La suma esperada no es un sha256. No se tocó nada."; exit 3; }
REAL=$(sha256sum < "$PAQUETE" | cut -d' ' -f1)
[ "$REAL" = "$SUMA" ] || { echo "La suma del paquete no coincide (esperada $SUMA, real $REAL): el paquete está dañado o cambiado. No se tocó nada."; exit 3; }
read -r COMMIT REF < <(git bundle list-heads "$PAQUETE" 2>/dev/null || true) || true
[[ "${COMMIT:-}" =~ ^[0-9a-f]{40}$ ]] && [ "${REF:-}" = refs/heads/aprobada ] || { echo "El archivo no es un paquete de versión. No se tocó nada."; exit 3; }
NOMBRE=$(basename "$PAQUETE" .bundle)
if [[ "$NOMBRE" =~ ^[0-9a-f]{40}$ ]] && [ "$NOMBRE" != "$COMMIT" ]; then echo "El paquete dice ser una versión y trae otra ($COMMIT). No se tocó nada."; exit 3; fi

# 3. No se pisa lo que hay sin pedido expreso.
if [ -e "$DESTINO" ] && [ -n "$(ls -A "$DESTINO" 2>/dev/null || true)" ] && [ "$PISAR" != si ]; then
  ACTUAL=$(git -C "$DESTINO" rev-parse HEAD 2>/dev/null || true)
  if [ -n "$ACTUAL" ] && [ "$ACTUAL" = "$(cat "$MARCA" 2>/dev/null || true)" ]; then
    echo "$DESTINO tiene la versión en uso (${ACTUAL:0:7}). No se tocó nada. Para reemplazarla, repetir con --pisar."
  else
    echo "$DESTINO ya existe y no está vacía. No se tocó nada. Para reemplazarla, repetir con --pisar."
  fi
  exit 4
fi

# 4. Se arma al lado y recién completa y comprobada ocupa el lugar.
mkdir -p "$(dirname "$DESTINO")"
NUEVA=$(mktemp -d "$(dirname "$DESTINO")/.restaurando.XXXXXX")
chmod 755 "$NUEVA"
git init -q "$NUEVA"
# El paquete trae ese commit sin su historia: se le avisa a git antes de recibirlo.
echo "$COMMIT" > "$NUEVA/.git/shallow"
git -C "$NUEVA" fetch -q "$(realpath "$PAQUETE")" refs/heads/aprobada
[ "$(git -C "$NUEVA" rev-parse FETCH_HEAD)" = "$COMMIT" ] || { echo "El paquete no trae la versión que dice. No se tocó nada."; exit 3; }
git -C "$NUEVA" checkout -q --detach FETCH_HEAD
git -C "$NUEVA" fsck --connectivity-only >/dev/null 2>&1 && git -C "$NUEVA" diff --quiet HEAD -- || { echo "La copia restaurada no pasó la comprobación. No se tocó nada."; exit 3; }
git -C "$NUEVA" remote add origin "$ORIGEN_GIT"
if [ -e "$DESTINO" ]; then
  if [ -n "$(ls -A "$DESTINO")" ]; then
    ANTERIOR=$DESTINO.anterior-$(date -u +%Y%m%d%H%M%S)
    mv "$DESTINO" "$ANTERIOR"
    echo "Lo que había quedó en $ANTERIOR."
  else
    rmdir "$DESTINO"
  fi
fi
mv "$NUEVA" "$DESTINO"; NUEVA=
echo "Versión $COMMIT restaurada en $DESTINO (suma del paquete comprobada)."
cat <<FIN
No se instaló ni se encendió nada. Para dejar el servidor en esta versión:
  sudo bash $DESTINO/servidor/instalar.sh
  sudo install -d -m 755 $(dirname "$MARCA") && echo $COMMIT | sudo tee $MARCA
Las claves no vienen en el paquete: hay que cargarlas de nuevo en /etc/vintage.
FIN

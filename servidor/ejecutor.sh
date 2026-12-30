#!/usr/bin/env bash
# Ejecutor propio de GitHub Actions en el servidor (self-hosted runner), para correr acá tareas livianas del repositorio.
# Nace apagado. Hace algo sólo si se cumplen las dos cosas:
#   1. la línea "ejecutor" figura en servidor/encendidos de la versión aprobada, y
#   2. el dueño pasó el código de registro (vale una hora, nunca va al repositorio): servidor/windows/6-ejecutor-github.ps1.
# Cuántas instancias hay (cada una corre una tarea a la vez) lo dice servidor/ejecutor-instancias. Todas juntas comparten
# un solo techo de memoria y de procesador (servidor/systemd/ejecutor.slice): sumar instancias no les saca lugar a los publicadores.
#
#   seguir    lo llama instalar.sh con cada versión: apaga lo que ya no se pide y enciende lo pedido si hay código.
#   listo     ¿está pedido y la versión instalada lo trae? Lo pregunta el paso de Windows antes de pedir el código.
#   recibir   recibe el código de registro por la entrada, instala, registra y enciende las instancias que falten.
#   apagar    para todo y borra el registro de esta máquina, sin esperar a servidor-aprobado (botón de emergencia).
#   estado    sólo mira.
#
# Corre con el usuario "ejecutor", que no es el de los publicadores: no lee /etc/vintage ni /var/lib/vintage y no tiene sudo.
# Sólo toma tareas que pidan la etiqueta amado-servidor: no lleva las etiquetas de fábrica (self-hosted, Linux, X64).
# Nunca muestra el código ni lo pone en los argumentos de otro programa.
set -euo pipefail
umask 077
[ "$(id -u)" = 0 ] || { echo "Correr como root."; exit 1; }

# Binario oficial de github.com/actions/runner, con versión y suma fijas: si el archivo no es exactamente ése, no se instala.
# La suma es la que publica la página de la versión. Para cambiar de versión se cambian las dos líneas juntas.
RUNNER_VERSION=2.339.1
RUNNER_SHA256=54f810059f43463d2caf9d57fec2fc04fab8f57fd207c6d77be57ff7f07ba11f

REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
ETC=${EJECUTOR_ETC:-/etc/ejecutor}
CASA=${EJECUTOR_CASA:-/var/lib/ejecutor}
UNIDADES=${EJECUTOR_UNIDADES:-/etc/systemd/system}
USUARIO=ejecutor
ETIQUETA=amado-servidor
URL_REPO=https://github.com/trexxeseba/amadolibros-web
PAQUETE=

pedido() { grep -qx ejecutor "$REPO/servidor/encendidos" 2>/dev/null; }
# De 1 a 4. Si el archivo falta o dice otra cosa, vale 1.
instancias() { local n; n=$(grep -Ex '[1-4]' "$REPO/servidor/ejecutor-instancias" 2>/dev/null | head -1) || true; echo "${n:-1}"; }
carpeta() { echo "$CASA/runner-$1"; }
servicio() { echo "ejecutor-github@$1.service"; }
registrado() { [ -f "$(carpeta "$1")/.runner" ]; }
# Las instancias que existen en esta máquina, pedidas o no.
existentes() { local d; for d in "$CASA"/runner-*; do [ -d "$d" ] && echo "${d##*-}"; done; return 0; }
# El programa de GitHub corre siempre con el usuario aislado, nunca como root.
como_ejecutor() { (cd "$(carpeta "$1")" && runuser -u "$USUARIO" -- "${@:2}"); }

usuario() {
  id "$USUARIO" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$CASA" --shell /usr/sbin/nologin "$USUARIO"
  # Si alguien lo sumó a otro grupo (sudo, vintage...), no se sigue.
  [ "$(id -nG "$USUARIO")" = "$USUARIO" ] || { echo "usuario_con_permisos_de_mas"; exit 1; }
}

# Baja el paquete una vez y comprueba la suma. Sin suma buena no se instala nada.
paquete() {
  [ -z "$PAQUETE" ] || return 0
  [[ "$RUNNER_SHA256" =~ ^[0-9a-f]{64}$ ]] || { echo "sin_suma"; exit 1; }
  PAQUETE=$(mktemp -d)
  trap 'rm -rf "$PAQUETE"' EXIT
  curl -fsSL --retry 3 --proto '=https' "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/actions-runner-linux-x64-$RUNNER_VERSION.tar.gz" -o "$PAQUETE/runner.tar.gz" \
    || { echo "no_se_pudo_bajar"; exit 1; }
  echo "$RUNNER_SHA256  $PAQUETE/runner.tar.gz" | sha256sum -c - >/dev/null 2>&1 || { echo "suma_incorrecta"; exit 1; }
}

binario() {
  local dir
  dir=$(carpeta "$1")
  [ ! -x "$dir/config.sh" ] || return 0
  paquete
  rm -rf "${dir:?}"
  mkdir -p "$dir"
  tar -xzf "$PAQUETE/runner.tar.gz" -C "$dir" --no-same-owner
  # Bibliotecas que pide el programa (script oficial, viene en el paquete) y zstd, para compartir la caché con las máquinas de GitHub.
  DEBIAN_FRONTEND=noninteractive "$dir/bin/installdependencies.sh" >/dev/null
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q zstd >/dev/null
  chmod 755 "$CASA"
  chown -R "$USUARIO:$USUARIO" "$dir"
}

# Para una instancia y borra su registro de esta máquina. En GitHub queda "sin conexión": la borra el paso de Windows
# con -Quitar, o GitHub solo a los 14 días.
apagar_una() {
  local dir
  dir=$(carpeta "$1")
  systemctl disable --now "$(servicio "$1")" >/dev/null 2>&1 || true
  rm -f "$ETC/encendido-$1"
  if registrado "$1"; then
    como_ejecutor "$1" ./config.sh remove --local >/dev/null 2>&1 || true
    rm -f "$dir/.runner" "$dir/.credentials" "$dir/.credentials_rsaparams"
  fi
}

apagar() {
  local i
  rm -f "$ETC/codigo"
  for i in $(existentes); do apagar_una "$i"; done
  echo "apagado"
}

# Registra y enciende las instancias pedidas que falten. El mismo código sirve para todas mientras no venza.
encender() {
  local codigo salida i
  [ -f "$ETC/codigo" ] || { echo "sin_codigo"; exit 1; }
  # El código vale una hora en GitHub: uno viejo se descarta sin probarlo.
  [ -n "$(find "$ETC/codigo" -mmin -55)" ] || { rm -f "$ETC/codigo"; echo "codigo_vencido"; exit 1; }
  codigo=$(cat "$ETC/codigo")
  # Se usa una sola vez: salga bien o mal, no queda guardado.
  rm -f "$ETC/codigo"
  usuario
  # El techo común de todas las instancias.
  cp -f "$REPO/servidor/systemd/ejecutor.slice" "$UNIDADES/ejecutor.slice"
  chmod 644 "$UNIDADES/ejecutor.slice"
  systemctl daemon-reload
  for ((i = 1; i <= $(instancias); i++)); do
    if registrado "$i" && [ -e "$ETC/encendido-$i" ]; then continue; fi
    binario "$i"
    apagar_una "$i"
    # El código viaja por el ambiente del programa (ACTIONS_RUNNER_INPUT_TOKEN), no por sus argumentos.
    if ! salida=$(ACTIONS_RUNNER_INPUT_TOKEN="$codigo" como_ejecutor "$i" ./config.sh --unattended --url "$URL_REPO" --name "$ETIQUETA-$i" \
        --labels "$ETIQUETA" --no-default-labels --work _work --replace 2>&1); then
      # De la respuesta se muestran las últimas líneas, con el código tapado por las dudas.
      tail -n 5 <<<"$salida" | sed "s/$codigo/(codigo)/g" >&2
      echo "registro_fallo"; exit 1
    fi
    touch "$ETC/encendido-$i"
    systemctl enable --now "$(servicio "$i")" >/dev/null 2>&1
  done
  echo "encendido"
}

mkdir -p "$ETC"
chmod 700 "$ETC"
case "${1:-}" in
  seguir)
    if ! pedido; then
      [ -z "$(existentes)" ] || apagar
      exit 0
    fi
    N=$(instancias)
    # Las que sobran (se bajó el número) se apagan.
    for i in $(existentes); do [ "$i" -le "$N" ] || apagar_una "$i"; done
    FALTAN=0
    for ((i = 1; i <= N; i++)); do
      if registrado "$i" && [ -e "$ETC/encendido-$i" ]; then systemctl enable --now "$(servicio "$i")" >/dev/null 2>&1; else FALTAN=$((FALTAN + 1)); fi
    done
    [ "$FALTAN" != 0 ] || { echo "encendido"; exit 0; }
    [ -f "$ETC/codigo" ] || { echo "pedido_sin_codigo"; exit 0; }
    encender
    ;;
  listo)
    pedido || { echo "no_pedido"; exit 1; }
    [ -f "$UNIDADES/ejecutor-github@.service" ] || { echo "falta_instalar"; exit 1; }
    echo "listo"
    ;;
  recibir)
    pedido || { echo "no_pedido"; exit 1; }
    T=$(mktemp "$ETC/.codigo-XXXXXX")
    # Windows manda saltos de línea propios. La forma tiene que ser la de un código: letras y números, nada más.
    tr -d '\r\n ' > "$T"
    grep -Eqx '[A-Za-z0-9_-]{20,120}' "$T" || { rm -f "$T"; echo "codigo_mal_recibido"; exit 1; }
    mv -f "$T" "$ETC/codigo"
    encender
    ;;
  apagar)
    apagar
    ;;
  estado)
    echo "pedido=$(pedido && echo si || echo no) instancias=$(instancias)"
    for i in $(existentes); do echo "$i: registrado=$(registrado "$i" && echo si || echo no) servicio=$(systemctl is-active "$(servicio "$i")" 2>/dev/null || true)"; done
    ;;
  *)
    echo "Uso: ejecutor.sh seguir|listo|recibir|apagar|estado"; exit 2
    ;;
esac

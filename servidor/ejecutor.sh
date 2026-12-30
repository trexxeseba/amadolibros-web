#!/usr/bin/env bash
# Ejecutor propio de GitHub Actions en el servidor (self-hosted runner), para correr acá tareas livianas del repositorio.
# Nace apagado. Hace algo sólo si se cumplen las dos cosas:
#   1. la línea "ejecutor" figura en servidor/encendidos de la versión aprobada, y
#   2. el dueño pasó el código de registro (vale una hora, nunca va al repositorio): servidor/windows/6-ejecutor-github.ps1.
#
#   seguir    lo llama instalar.sh con cada versión: si se sacó la línea lo apaga; si está pedido y hay código, lo enciende.
#   listo     ¿está pedido y la versión instalada lo trae? Lo pregunta el paso de Windows antes de pedir el código.
#   recibir   recibe el código de registro por la entrada, instala, registra y enciende.
#   apagar    lo para y borra el registro de esta máquina, sin esperar a servidor-aprobado (botón de emergencia).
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
DIR=$CASA/runner
USUARIO=ejecutor
ETIQUETA=amado-servidor
NOMBRE=amado-servidor-1
SERVICIO=ejecutor-github.service
URL_REPO=https://github.com/trexxeseba/amadolibros-web

pedido() { grep -qx ejecutor "$REPO/servidor/encendidos" 2>/dev/null; }
registrado() { [ -f "$DIR/.runner" ]; }
# El programa de GitHub corre siempre con el usuario aislado, nunca como root.
como_ejecutor() { (cd "$DIR" && runuser -u "$USUARIO" -- "$@"); }

usuario() {
  id "$USUARIO" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$CASA" --shell /usr/sbin/nologin "$USUARIO"
  # Si alguien lo sumó a otro grupo (sudo, vintage...), no se sigue.
  [ "$(id -nG "$USUARIO")" = "$USUARIO" ] || { echo "usuario_con_permisos_de_mas"; exit 1; }
}

binario() {
  [ ! -x "$DIR/config.sh" ] || return 0
  [[ "$RUNNER_SHA256" =~ ^[0-9a-f]{64}$ ]] || { echo "sin_suma"; exit 1; }
  local t
  t=$(mktemp -d)
  curl -fsSL --retry 3 --proto '=https' "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/actions-runner-linux-x64-$RUNNER_VERSION.tar.gz" -o "$t/runner.tar.gz" \
    || { rm -rf "$t"; echo "no_se_pudo_bajar"; exit 1; }
  echo "$RUNNER_SHA256  $t/runner.tar.gz" | sha256sum -c - >/dev/null 2>&1 || { rm -rf "$t"; echo "suma_incorrecta"; exit 1; }
  rm -rf "${DIR:?}"
  mkdir -p "$DIR"
  tar -xzf "$t/runner.tar.gz" -C "$DIR" --no-same-owner
  rm -rf "$t"
  # Bibliotecas que pide el programa (script oficial, viene en el paquete) y zstd, para compartir la caché con las máquinas de GitHub.
  DEBIAN_FRONTEND=noninteractive "$DIR/bin/installdependencies.sh" >/dev/null
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q zstd >/dev/null
  chmod 755 "$CASA"
  chown -R "$USUARIO:$USUARIO" "$CASA"
}

# Borra el registro de esta máquina. En GitHub queda como "sin conexión": lo borra el paso de Windows con -Quitar, o GitHub solo a los 14 días.
desregistrar() {
  registrado || return 0
  como_ejecutor ./config.sh remove --local >/dev/null 2>&1 || true
  rm -f "$DIR/.runner" "$DIR/.credentials" "$DIR/.credentials_rsaparams"
}

apagar() {
  systemctl disable --now "$SERVICIO" >/dev/null 2>&1 || true
  rm -f "$ETC/encendido" "$ETC/codigo"
  desregistrar
  echo "apagado"
}

encender() {
  local codigo salida
  [ -f "$ETC/codigo" ] || { echo "sin_codigo"; exit 1; }
  # El código vale una hora en GitHub: uno viejo se descarta sin probarlo.
  [ -n "$(find "$ETC/codigo" -mmin -55)" ] || { rm -f "$ETC/codigo"; echo "codigo_vencido"; exit 1; }
  codigo=$(cat "$ETC/codigo")
  # Se usa una sola vez: salga bien o mal, no queda guardado.
  rm -f "$ETC/codigo"
  usuario
  binario
  systemctl disable --now "$SERVICIO" >/dev/null 2>&1 || true
  desregistrar
  # El código viaja por el ambiente del programa (ACTIONS_RUNNER_INPUT_TOKEN), no por sus argumentos.
  if ! salida=$(ACTIONS_RUNNER_INPUT_TOKEN="$codigo" como_ejecutor ./config.sh --unattended --url "$URL_REPO" --name "$NOMBRE" \
      --labels "$ETIQUETA" --no-default-labels --work _work --replace 2>&1); then
    rm -f "$ETC/encendido"
    # De la respuesta se muestran las últimas líneas, con el código tapado por las dudas.
    tail -n 5 <<<"$salida" | sed "s/$codigo/(codigo)/g" >&2
    echo "registro_fallo"; exit 1
  fi
  touch "$ETC/encendido"
  systemctl enable --now "$SERVICIO" >/dev/null 2>&1
  echo "encendido"
}

mkdir -p "$ETC"
chmod 700 "$ETC"
case "${1:-}" in
  seguir)
    if ! pedido; then
      if [ -e "$ETC/encendido" ] || registrado; then apagar; fi
      exit 0
    fi
    if registrado && [ -e "$ETC/encendido" ]; then systemctl enable --now "$SERVICIO" >/dev/null 2>&1; echo "encendido"; exit 0; fi
    [ -f "$ETC/codigo" ] || { echo "pedido_sin_codigo"; exit 0; }
    encender
    ;;
  listo)
    pedido || { echo "no_pedido"; exit 1; }
    [ -f "$UNIDADES/$SERVICIO" ] || { echo "falta_instalar"; exit 1; }
    echo "listo"
    ;;
  recibir)
    pedido || { echo "no_pedido"; exit 1; }
    T=$(mktemp "$ETC/.codigo-XXXXXX")
    trap 'rm -f "$T"' EXIT
    # Windows manda saltos de línea propios. La forma tiene que ser la de un código: letras y números, nada más.
    tr -d '\r\n ' > "$T"
    grep -Eqx '[A-Za-z0-9_-]{20,120}' "$T" || { echo "codigo_mal_recibido"; exit 1; }
    mv -f "$T" "$ETC/codigo"
    encender
    ;;
  apagar)
    apagar
    ;;
  estado)
    echo "pedido=$(pedido && echo si || echo no) registrado=$(registrado && echo si || echo no) servicio=$(systemctl is-active "$SERVICIO" 2>/dev/null || true)"
    ;;
  *)
    echo "Uso: ejecutor.sh seguir|listo|recibir|apagar|estado"; exit 2
    ;;
esac

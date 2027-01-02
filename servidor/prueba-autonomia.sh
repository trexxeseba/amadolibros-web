#!/usr/bin/env bash
# Ensayo de autonomía del servidor: ¿sigue andando solo si GitHub no contesta, y vuelve solo después de un reinicio?
#
# SE CORRE A MANO, por una persona (o Claude con su permiso), entrando al servidor. No lo instala instalar.sh, no es un
# servicio ni tiene horario, y sin la frase de confirmación no hace nada.
#
#   sudo bash servidor/prueba-autonomia.sh bloquear MINUTOS [rechazar|colgar] --confirmo-ensayo-en-este-servidor
#       Le corta a ESTE servidor la salida hacia github.com y api.github.com durante MINUTOS (de 5 a 180) y mira qué pasa.
#       "rechazar" (lo normal): GitHub contesta que no enseguida. "colgar": GitHub no contesta nada y cada pedido espera.
#       Al terminar, al cortarlo con Ctrl+C o si se cae la conexión, saca el bloqueo. Siempre.
#   sudo bash servidor/prueba-autonomia.sh tras-reinicio --confirmo-ensayo-en-este-servidor
#       Sólo mira: después de reiniciar el servidor a mano (sudo reboot), comprueba que todo volvió solo. No reinicia nada.
#   sudo bash servidor/prueba-autonomia.sh desbloquear
#       Saca el bloqueo si hubiera quedado. No pide confirmación: sólo quita lo que puso este guion.
#
# Qué NO hace: no publica, no toca Mercado Libre ni la base, no lee claves, no cambia horarios ni encendidos, no reinicia.
#
# El bloqueo es una regla del cortafuegos en una cadena propia (PRUEBA_AUTONOMIA). Tres formas de que se vaya:
#   1. este guion la saca al salir, por cualquier motivo;
#   2. un proceso aparte la saca solo, dos minutos después del plazo, aunque a este guion lo maten;
#   3. no se guarda en el disco: un reinicio del servidor también la borra.
#
# OJO, mientras dura el bloqueo en el servidor de verdad:
#   - no llegan versiones nuevas y SBS no publica (no puede leer la lista de Hermes);
#   - el vigía de denuncias del servidor NO vigila y SBS no cuida el token (necesitan api.github.com para bajar las
#     listas del filtro). El vigía de GitHub (vintage-vigia.yml) sigue corriendo afuera: comprobarlo antes de empezar.
# Por eso: plazo corto (30 a 60 minutos alcanzan para ver dos vueltas de todo) y fuera del horario de más altas.
set -uo pipefail

FRASE='--confirmo-ensayo-en-este-servidor'
CADENA=PRUEBA_AUTONOMIA
DESTINOS=(github.com api.github.com)
ETC=${VINTAGE_ETC:-/etc/vintage}
MARCA=${VINTAGE_VERSION_MARCA:-/var/lib/vintage-version/instalada}
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
BASE=${VINTAGE_BASE:-/var/lib/vintage/sbs}
# Sólo para comprobar si GitHub contesta. Es la dirección pública que ya está en servidor/arranque.yml.
SONDA=https://github.com/trexxeseba/amadolibros-web.git

uso() { sed -n '2,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }
ORDEN=${1:-}
[ -n "$ORDEN" ] || { uso; exit 2; }
shift
CONFIRMADO=no
ARGS=()
for a in "$@"; do if [ "$a" = "$FRASE" ]; then CONFIRMADO=si; else ARGS+=("$a"); fi; done

[ "$(id -u)" = 0 ] || { echo "Correr como root (sudo)."; exit 1; }
# Nunca como servicio ni desde un horario de systemd: es un ensayo que alguien mira.
[ -z "${INVOCATION_ID:-}" ] || { echo "Este ensayo no corre como servicio ni con un horario: se corre a mano."; exit 1; }
command -v systemctl >/dev/null || { echo "Esta máquina no tiene systemd: no es el servidor."; exit 1; }

fallas=0
respaldo=
durmiendo=
# Espera que se puede interrumpir: una señal (TERM, HUP) corta la espera enseguida en vez de aguardar a que termine.
dormir() { sleep "$1" >/dev/null 2>&1 & durmiendo=$!; wait "$durmiendo"; }
bien() { echo "  BIEN      $*"; }
mal() { echo "  FALLA     $*"; fallas=$((fallas + 1)); }
nota() { echo "  NOTA      $*"; }
falta() { echo "  PENDIENTE $*"; }
anotada() { cat "$MARCA" 2>/dev/null || true; }
cabeza() { git -C "$REPO" rev-parse HEAD 2>/dev/null || true; }
dato() { systemctl show "$1" -p "$2" --value 2>/dev/null || true; }
encendido() { [ -e "$ETC/$1-encendido" ]; }

# ───────────── Bloqueo ─────────────

hay_bloqueo() { iptables -w -S "$CADENA" >/dev/null 2>&1 || ip6tables -w -S "$CADENA" >/dev/null 2>&1; }
# Se puede repetir sin daño: cada paso tolera que ya no haya nada que sacar.
sacar_bloqueo() {
  local t
  for t in iptables ip6tables; do
    command -v "$t" >/dev/null || continue
    while "$t" -w -D OUTPUT -j "$CADENA" 2>/dev/null; do :; done
    "$t" -w -F "$CADENA" 2>/dev/null || true
    "$t" -w -X "$CADENA" 2>/dev/null || true
  done
}
direcciones() { getent "$1" "${DESTINOS[@]}" 2>/dev/null | awk '{print $1}' | grep -v '^::ffff:' | sort -u; }
# Agrega las direcciones de GitHub que todavía no estén en la cadena (GitHub las va cambiando).
bloquear_direcciones() {
  local ip nuevas=0
  for ip in $(direcciones ahostsv4); do
    iptables -w -C "$CADENA" -d "$ip" -p tcp -j "${ACCION[@]}" 2>/dev/null || { iptables -w -A "$CADENA" -d "$ip" -p tcp -j "${ACCION[@]}" && nuevas=$((nuevas + 1)); }
  done
  if [ "$CON_V6" = si ]; then
    for ip in $(direcciones ahostsv6); do
      ip6tables -w -C "$CADENA" -d "$ip" -p tcp -j "${ACCION6[@]}" 2>/dev/null || { ip6tables -w -A "$CADENA" -d "$ip" -p tcp -j "${ACCION6[@]}" && nuevas=$((nuevas + 1)); }
    done
  fi
  echo "$nuevas"
}
github_contesta() { timeout -k 2 12 git ls-remote "$SONDA" HEAD >/dev/null 2>&1; }
api_contesta() { curl -fsS -m 10 -o /dev/null https://api.github.com/zen 2>/dev/null; }

# Una línea por servicio: cómo terminó su última corrida.
foto() {
  local s
  echo "  $(date -u +%H:%M:%S) versión anotada ${1:0:7}, código ${2:0:7}"
  for s in vintage-version vintage-sbs vintage-vigia vintage-medidas vintage-estreno vintage-librerias; do
    echo "    $s: $(dato "$s.service" ActiveState), última corrida $(dato "$s.service" Result) (código $(dato "$s.service" ExecMainStatus))"
  done
}

orden_bloquear() {
  local minutos=${ARGS[0]:-} modo=${ARGS[1]:-rechazar}
  [ "$CONFIRMADO" = si ] || { echo "Falta la frase de confirmación al final: $FRASE"; exit 2; }
  [[ "$minutos" =~ ^[0-9]{1,3}$ ]] && [ "$minutos" -ge 5 ] && [ "$minutos" -le 180 ] || { echo "Decir cuántos minutos dura el bloqueo: de 5 a 180."; exit 2; }
  case "$modo" in
    rechazar) ACCION=(REJECT --reject-with tcp-reset); ACCION6=(REJECT --reject-with tcp-reset);;
    colgar) ACCION=(DROP); ACCION6=(DROP);;
    *) echo "Modo desconocido: $modo (rechazar o colgar)."; exit 2;;
  esac
  [ "${#ARGS[@]}" -le 2 ] || { echo "Sobran argumentos: ${ARGS[*]:2}"; exit 2; }
  command -v iptables >/dev/null || { echo "Falta iptables."; exit 1; }
  CON_V6=no; if command -v ip6tables >/dev/null; then CON_V6=si; fi
  ! hay_bloqueo || { echo "Ya hay un bloqueo puesto (otro ensayo en curso o uno que no cerró). Sacarlo con: desbloquear"; exit 1; }
  [ -n "$(direcciones ahostsv4)" ] || { echo "No se pudieron averiguar las direcciones de GitHub: no se bloquea nada."; exit 1; }
  github_contesta || { echo "GitHub ya no contesta desde acá antes de empezar: el ensayo no mediría nada. No se bloquea."; exit 1; }

  local v0 c0 inicio pasos i
  v0=$(anotada); c0=$(cabeza); inicio=$(date -u '+%Y-%m-%d %H:%M:%S')
  echo "Ensayo: $minutos minutos sin GitHub (modo $modo). Empieza $inicio UTC."
  echo "Antes de bloquear:"; foto "$v0" "$c0"

  # Desde acá, pase lo que pase, el bloqueo se saca al salir.
  al_salir() {
    sacar_bloqueo
    [ -z "$respaldo" ] || kill "$respaldo" 2>/dev/null || true
    [ -z "$durmiendo" ] || kill "$durmiendo" 2>/dev/null || true
    echo "Bloqueo retirado."
  }
  trap al_salir EXIT
  trap 'echo "Interrumpido: se retira el bloqueo."; exit 130' INT TERM HUP
  # Respaldo: un proceso aparte saca el bloqueo dos minutos después del plazo aunque a este guion lo maten sin aviso.
  setsid bash -c 'sleep "$1"; for t in iptables ip6tables; do command -v "$t" >/dev/null || continue; while "$t" -w -D OUTPUT -j "$2" 2>/dev/null; do :; done; "$t" -w -F "$2" 2>/dev/null; "$t" -w -X "$2" 2>/dev/null; done' - "$((minutos * 60 + 120))" "$CADENA" >/dev/null 2>&1 &
  respaldo=$!

  iptables -w -N "$CADENA" || { echo "No se pudo crear la regla."; exit 1; }
  [ "$CON_V6" = no ] || ip6tables -w -N "$CADENA" 2>/dev/null || CON_V6=no
  bloquear_direcciones >/dev/null
  iptables -w -I OUTPUT 1 -j "$CADENA" || { echo "No se pudo poner la regla."; exit 1; }
  [ "$CON_V6" = no ] || ip6tables -w -I OUTPUT 1 -j "$CADENA" || true
  if github_contesta || api_contesta; then echo "El bloqueo no tuvo efecto (GitHub sigue contestando): se suspende el ensayo."; exit 1; fi
  echo "GitHub bloqueado. Se mira una vez por minuto. Ctrl+C lo corta y retira el bloqueo."

  pasos=$minutos
  for ((i = 1; i <= pasos; i++)); do
    dormir 60
    [ "$(bloquear_direcciones)" = 0 ] || echo "  (GitHub cambió de dirección: se sumó al bloqueo)"
    if [ $((i % 5)) = 0 ] || [ "$i" = "$pasos" ]; then foto "$(anotada)" "$(cabeza)"; fi
  done

  echo
  echo "Resultado, con GitHub todavía bloqueado:"
  local diario
  [ "$(anotada)" = "$v0" ] && bien "la versión anotada no cambió (${v0:0:7})" || mal "la versión anotada cambió: de ${v0:0:7} a $(anotada)"
  [ "$(cabeza)" = "$c0" ] && bien "el código instalado no cambió: no hubo vuelta atrás ni instalación" || mal "el código instalado cambió: de ${c0:0:7} a $(cabeza)"
  diario=$(journalctl -u vintage-version.service --since "$inicio" --utc --no-pager -o cat 2>/dev/null || true)
  if grep -qE 'Se instala|La instalación falló' <<<"$diario"; then mal "seguir-version intentó instalar o volver atrás durante el bloqueo"; else bien "seguir-version no instaló ni volvió atrás"; fi
  [ "$(dato vintage-version.service Result)" = success ] && nota "la última revisión de versión figura bien: puede no haber corrido todavía con el bloqueo puesto" || bien "la revisión de versión falla, como se espera sin GitHub ($(dato vintage-version.service Result))"
  [ "$(dato vintage-medidas.service Result)" = success ] && bien "las medidas siguen" || mal "las medidas fallaron ($(dato vintage-medidas.service Result))"
  if encendido librerias; then [ "$(dato vintage-librerias.service ActiveState)" = active ] && bien "el lector de librerías sigue corriendo" || mal "el lector de librerías no está corriendo"; else nota "lector de librerías apagado: no se evalúa"; fi
  if encendido vigia; then
    [ "$(dato vintage-vigia.service Result)" = success ] && bien "el vigía de denuncias sigue vigilando" || mal "el vigía de denuncias NO corre sin GitHub ($(dato vintage-vigia.service Result)). Hallazgo conocido: baja las listas del filtro de api.github.com al arrancar"
  else nota "vigía apagado en este servidor: no se evalúa"; fi
  if encendido sbs; then
    diario=$(journalctl -u vintage-sbs.service --since "$inicio" --utc --no-pager -o cat 2>/dev/null || true)
    if [ -z "$diario" ]; then falta "SBS no llegó a correr durante el bloqueo (una vez por hora): alargar el plazo"
    else
      grep -q 'No se pudo leer lo publicado por Hermes' <<<"$diario" && bien "SBS no publicó sin la lista de Hermes" || mal "SBS corrió y no dijo que le faltaba la lista de Hermes: revisar 'journalctl -u vintage-sbs'"
      grep -q '"estado":"token_vigente"' <<<"$diario" && bien "SBS cuidó el token" || mal "SBS no cuidó el token sin GitHub. Hallazgo conocido: el publicador baja las listas del filtro de api.github.com al arrancar"
    fi
  else nota "SBS apagado en este servidor: no se evalúa"; fi

  sacar_bloqueo
  echo
  echo "Bloqueo retirado. Se espera que GitHub vuelva a contestar y que el servidor retome solo (hasta 12 minutos)."
  for ((i = 1; i <= 24; i++)); do
    if github_contesta && [ "$(dato vintage-version.service Result)" = success ]; then break; fi
    dormir 30
  done
  github_contesta && bien "GitHub vuelve a contestar desde el servidor" || mal "GitHub sigue sin contestar desde el servidor: correr 'desbloquear' y revisar"
  [ "$(dato vintage-version.service Result)" = success ] && bien "la revisión de versión volvió a andar sola" || mal "la revisión de versión todavía no anduvo: mirar 'journalctl -u vintage-version -n 20'"
  echo "Después del ensayo:"; foto "$(anotada)" "$(cabeza)"
  echo
  [ "$fallas" = 0 ] && echo "Ensayo sin fallas." || echo "Ensayo con $fallas falla(s)."
  [ "$fallas" = 0 ] || exit 1
}

# ───────────── Después de un reinicio ─────────────

# Cada horario: ¿quedó habilitado y esperando? ¿Su servicio ya corrió desde que arrancó la máquina?
revisar_reloj() {
  local nombre=$1 debe=$2 por=$3 hab act
  hab=$(systemctl is-enabled "$nombre.timer" 2>/dev/null || true); act=$(systemctl is-active "$nombre.timer" 2>/dev/null || true)
  if [ "$debe" = no ]; then
    [ "$hab" != enabled ] && nota "$nombre: apagado, como corresponde ($por)" || mal "$nombre: el horario está habilitado pero $por: systemd lo dispara y no corre"
    return
  fi
  [ "$hab" = enabled ] || { mal "$nombre: el horario NO está habilitado ($hab): no vuelve solo con el arranque"; return; }
  [ "$act" = active ] || { mal "$nombre: habilitado pero no está esperando ($act)"; return; }
  if [ -n "$(journalctl -b -u "$nombre.service" -n 1 --no-pager -o cat 2>/dev/null)" ]; then
    case "$(dato "$nombre.service" Result)" in
      success) bien "$nombre: habilitado, y ya corrió bien desde el arranque";;
      *) mal "$nombre: habilitado y corrió desde el arranque, pero terminó mal ($(dato "$nombre.service" Result)): journalctl -b -u $nombre -n 30";;
    esac
  else
    falta "$nombre: habilitado y esperando, todavía no corrió desde el arranque. Volver a mirar en unos minutos"
  fi
}

orden_tras_reinicio() {
  [ "$CONFIRMADO" = si ] || { echo "Falta la frase de confirmación al final: $FRASE"; exit 2; }
  [ "${#ARGS[@]}" = 0 ] || { echo "Sobran argumentos: ${ARGS[*]}"; exit 2; }
  local min v c f
  min=$(( $(cut -d. -f1 /proc/uptime) / 60 ))
  echo "El servidor arrancó hace $min minutos. Sólo se mira: no se cambia nada."
  [ "$min" -ge 15 ] || echo "(La revisión de versión corre a los 10 minutos del arranque y SBS al minuto: antes de los 15, algo puede figurar pendiente.)"
  echo "Horarios:"
  revisar_reloj vintage-version si ''
  revisar_reloj vintage-estreno si ''
  revisar_reloj vintage-medidas si ''
  if encendido vigia; then revisar_reloj vintage-vigia si ''; else revisar_reloj vintage-vigia no 'falta el archivo vigia-encendido'; fi
  if encendido sbs; then revisar_reloj vintage-sbs si ''; else revisar_reloj vintage-sbs no 'falta el archivo sbs-encendido'; fi
  # Las fechas corren sólo de madrugada (04 a 10 UTC): fuera de ese horario alcanza con que esté esperando.
  if encendido sbs; then
    [ "$(systemctl is-enabled vintage-sbs-fechas.timer 2>/dev/null)" = enabled ] && [ "$(systemctl is-active vintage-sbs-fechas.timer 2>/dev/null)" = active ] && bien "vintage-sbs-fechas: habilitado y esperando su horario de madrugada" || mal "vintage-sbs-fechas: no quedó habilitado o no está esperando"
  fi
  echo "Lector de librerías:"
  if encendido librerias; then
    [ "$(systemctl is-enabled vintage-librerias.service 2>/dev/null)" = enabled ] && [ "$(dato vintage-librerias.service ActiveState)" = active ] && bien "habilitado y corriendo" || mal "encendido pero no está corriendo ($(systemctl is-enabled vintage-librerias.service 2>/dev/null), $(dato vintage-librerias.service ActiveState))"
  else nota "apagado (falta librerias-encendido)"; fi
  echo "Versión:"
  v=$(anotada); c=$(cabeza)
  [[ "$v" =~ ^[0-9a-f]{40}$ ]] && bien "versión anotada: ${v:0:7}" || mal "la versión anotada no es válida: el publicador no corre hasta que la revisión de versión la reponga"
  [ -n "$c" ] && [ "$c" = "$v" ] && bien "el código instalado es la versión anotada" || mal "el código instalado (${c:0:7}) no es la versión anotada (${v:0:7}): instalación a medias. Se repara en la próxima revisión de versión"
  echo "Restos de una corrida cortada:"
  for f in "$REPO/.git/index.lock" "$REPO/.git/shallow.lock" "$BASE/repo/.git/index.lock" "$BASE/repo/.git/shallow.lock"; do
    [ ! -e "$f" ] || nota "quedó $f: lo saca solo la próxima corrida de ese guion"
  done
  f=$(find "$BASE" -maxdepth 1 -name 'tmp.*' 2>/dev/null | wc -l)
  [ "$f" = 0 ] && bien "sin carpetas temporales de corridas cortadas" || nota "$f carpeta(s) temporal(es) de una corrida cortada: las borra la próxima subida"
  ! hay_bloqueo && bien "sin bloqueo de GitHub puesto" || mal "quedó puesto el bloqueo de GitHub: correr 'desbloquear'"
  echo "Sistema:"
  f=$(systemctl list-units --failed --no-legend --plain 'vintage-*' 2>/dev/null | awk '{print $1}' | tr '\n' ' ')
  [ -z "$f" ] && bien "ninguna unidad de Vintage en estado de falla" || mal "unidades en falla: $f"
  ufw status 2>/dev/null | grep -q '^Status: active' && bien "cortafuegos activo" || mal "el cortafuegos no está activo"
  github_contesta && bien "GitHub contesta desde el servidor" || nota "GitHub no contesta desde el servidor en este momento"
  echo "Próximos horarios:"; systemctl list-timers 'vintage-*' --no-pager 2>/dev/null | sed 's/^/  /'
  echo
  [ "$fallas" = 0 ] && echo "Sin fallas. Lo que figure PENDIENTE se vuelve a mirar corriendo esto mismo más tarde." || echo "$fallas falla(s)."
  [ "$fallas" = 0 ] || exit 1
}

case "$ORDEN" in
  bloquear) orden_bloquear;;
  tras-reinicio) orden_tras_reinicio;;
  desbloquear) sacar_bloqueo; hay_bloqueo && { echo "No se pudo sacar el bloqueo: revisar 'iptables -S OUTPUT'."; exit 1; } || echo "Sin bloqueo de GitHub.";;
  *) uso; exit 2;;
esac

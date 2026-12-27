#!/usr/bin/env bash
# Deja el servidor como dice servidor/deseado.conf. Lo llama instalar.sh. Se puede correr más de una vez.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Correr como root."; exit 1; }
CONF=${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/deseado.conf}
leer() { sed -n "s/^$1=\([a-z]*\)[[:space:]]*$/\1/p" "$CONF" | tail -1; }
SBS=$(leer SBS); RECIBIDOR=$(leer RECIBIDOR)

# Los horarios quedan puestos siempre; lo que decide si una corrida arranca es el archivo sbs-encendido.
systemctl enable --now vintage-al-dia.timer vintage-sbs.timer vintage-sbs-fechas.timer >/dev/null
if [ "$SBS" = encendido ]; then
  # Sin claves no se enciende: la corrida fallaría a cada hora.
  if grep -q "^SBS_PASSWORD='..*'$" /etc/vintage/publicadores.secret; then touch /etc/vintage/sbs-encendido; else echo "SBS pedido encendido pero faltan las claves: queda apagado."; rm -f /etc/vintage/sbs-encendido; fi
else
  rm -f /etc/vintage/sbs-encendido
fi

if [ "$RECIBIDOR" = abierto ]; then
  ufw allow 8443/tcp >/dev/null
  systemctl enable vintage-recibidor.service >/dev/null 2>&1
  systemctl restart vintage-recibidor.service
else
  systemctl disable --now vintage-recibidor.service >/dev/null 2>&1 || true
  ufw delete allow 8443/tcp >/dev/null 2>&1 || true
fi
echo "Estado aplicado: SBS=${SBS:-apagado} RECIBIDOR=${RECIBIDOR:-cerrado}"

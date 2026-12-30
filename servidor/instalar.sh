#!/usr/bin/env bash
# Prepara el servidor de los publicadores de Amado Vintage (Ubuntu 24.04, x64). Se puede correr más de una vez.
# No enciende publicadores: eso lo hace estrenar-sbs.sh, sólo con lo que figura en servidor/encendidos y después de probarlo.
#   sudo bash servidor/instalar.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Correr como root."; exit 1; }
AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export DEBIAN_FRONTEND=noninteractive

# Node oficial, con versión y suma fijas: si el archivo no es exactamente ése, no se instala.
NODE_VERSION=v22.24.0
NODE_SHA256=d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2

apt-get update -q
apt-get install -y -q ca-certificates curl git jq ufw unattended-upgrades util-linux xz-utils
if [ "$(/usr/local/bin/node --version 2>/dev/null || true)" != "$NODE_VERSION" ]; then
  T=$(mktemp -d)
  curl -fsSL --retry 3 "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-linux-x64.tar.xz" -o "$T/node.tar.xz"
  echo "$NODE_SHA256  $T/node.tar.xz" | sha256sum -c -
  tar -xJf "$T/node.tar.xz" -C /usr/local --strip-components=1 --no-same-owner
  rm -rf "$T"
fi
timedatectl set-timezone Etc/UTC

# Sólo entra SSH, y sólo con llave.
ufw allow OpenSSH >/dev/null
ufw --force enable >/dev/null
if [ -s /root/.ssh/authorized_keys ]; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/10-solo-llave.conf
  sshd -t && systemctl reload ssh
else
  echo "AVISO: root no tiene llave SSH; no se apaga la entrada con contraseña para no perder el acceso."
fi
systemctl enable --now unattended-upgrades >/dev/null

id vintage >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/vintage --shell /usr/sbin/nologin vintage
# El lector abre webs ajenas: tiene usuario propio, que no puede tocar nada de los publicadores.
id librerias >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin librerias
install -d -m 750 -o vintage -g vintage /var/lib/vintage /var/lib/vintage/sbs
# Las claves las lee sólo root: systemd se las pasa a cada servicio al arrancar.
install -d -m 700 -o root -g root /etc/vintage
# Las claves se cargan en este archivo, en el servidor. Nunca van al repositorio.
[ -e /etc/vintage/publicadores.secret ] || install -m 600 "$AQUI/publicadores.secret.example" /etc/vintage/publicadores.secret

install -d -m 755 /usr/local/lib/vintage
install -m 755 "$AQUI/correr-sbs.sh" /usr/local/lib/vintage/correr-sbs.sh
install -m 755 "$AQUI/estrenar-sbs.sh" /usr/local/lib/vintage/estrenar-sbs.sh
install -m 755 "$AQUI/seguir-version.sh" /usr/local/lib/vintage/seguir-version.sh
# Acceso del lector de librerías: una llave que sólo sirve para eso. Se carga en el servidor, nunca en el repositorio.
[ -e /etc/vintage/librerias.secret ] || install -m 600 "$AQUI/librerias.secret.example" /etc/vintage/librerias.secret
chown root:root /etc/vintage/publicadores.secret /etc/vintage/librerias.secret
chmod 600 /etc/vintage/publicadores.secret /etc/vintage/librerias.secret
install -m 644 "$AQUI"/systemd/*.service "$AQUI"/systemd/*.timer /etc/systemd/system/
systemctl daemon-reload
# Comprueba cada versión nueva y enciende sólo lo que figura en servidor/encendidos.
systemctl enable vintage-estreno.timer
systemctl restart vintage-estreno.timer
# Medida del servidor: sólo mira y anota. Va siempre encendida.
systemctl enable --now vintage-medidas.timer
# Ejecutor propio de GitHub Actions: nace apagado. Sólo hace algo si "ejecutor" figura en servidor/encendidos y el dueño pasó el código.
bash "$AQUI/ejecutor.sh" seguir || echo "AVISO: el ejecutor de GitHub no quedó como pide servidor/encendidos."
echo "Listo. Se encienden sólo los publicadores de servidor/encendidos, después de probarlos."

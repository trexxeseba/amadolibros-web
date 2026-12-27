#!/usr/bin/env bash
# Prepara el servidor de los publicadores de Amado Vintage (Ubuntu 24.04, x64). Se puede correr más de una vez.
# Deja todo instalado; qué queda encendido lo dice servidor/deseado.conf (hoy, ningún publicador).
#   sudo bash servidor/instalar.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Correr como root."; exit 1; }
AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export DEBIAN_FRONTEND=noninteractive

# Node oficial, con versión y suma fijas: si el archivo no es exactamente ése, no se instala.
NODE_VERSION=v22.24.0
NODE_SHA256=d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2

apt-get update -q
apt-get install -y -q ca-certificates curl git jq openssl ufw unattended-upgrades util-linux xz-utils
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
install -d -m 750 -o vintage -g vintage /var/lib/vintage /var/lib/vintage/sbs
install -d -m 750 -o root -g vintage /etc/vintage
# Las claves se cargan en este archivo, en el servidor. Nunca van al repositorio.
[ -e /etc/vintage/publicadores.secret ] || install -m 640 -o root -g vintage "$AQUI/publicadores.secret.example" /etc/vintage/publicadores.secret

install -d -m 755 /usr/local/lib/vintage
install -m 755 "$AQUI/correr-sbs.sh" /usr/local/lib/vintage/correr-sbs.sh
install -m 755 "$AQUI/al-dia.sh" "$AQUI/aplicar-deseado.sh" /usr/local/lib/vintage/
install -m 644 "$AQUI/recibidor.mjs" /usr/local/lib/vintage/recibidor.mjs
install -m 644 "$AQUI"/systemd/*.service "$AQUI"/systemd/*.timer /etc/systemd/system/
systemctl daemon-reload

# Certificado propio de la puerta de administración. Se crea una vez; su huella pública va al final de esta salida
# y es lo que el workflow servidor-claves.yml exige ver antes de mandar una sola clave.
R=/etc/vintage/recibidor
install -d -m 700 -o root -g root "$R"
if [ ! -s "$R/recibidor.crt" ]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 -subj "/CN=vintage-publicadores" \
    -keyout "$R/recibidor.llave" -out "$R/recibidor.crt" 2>/dev/null
  chmod 600 "$R/recibidor.llave"
fi

# Encendido y apagado salen de servidor/deseado.conf, no de este instalador.
bash "$AQUI/aplicar-deseado.sh" "$AQUI/deseado.conf"
git -C "$AQUI/.." rev-parse "HEAD:servidor" > /var/lib/vintage/servidor-aplicado 2>/dev/null || true
echo "Listo. Para encender un publicador: servidor/README.md."
echo "HUELLA_RECIBIDOR=$(openssl x509 -in "$R/recibidor.crt" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64)"

# Servidor de los publicadores de Amado Vintage

Un servidor (Hetzner, x64, Ubuntu 24.04) que corre los publicadores con systemd, en lugar de GitHub Actions.
Sólo Amado Vintage. `instalar.sh` deja todo instalado y **apagado**.

## Qué hay

| Archivo | Qué hace |
| --- | --- |
| `instalar.sh` | Paquetes, Node con suma fija, firewall (sólo SSH con llave), usuario `vintage`, servicios. Se puede repetir. |
| `correr-sbs.sh` | Una corrida de SBS, igual a la de `vintage-nube.yml`, siempre con el código de `main`. |
| `systemd/` | Servicio y horario de la subida (minuto 37) y de las fechas de madrugada. |
| `publicadores.secret.example` | Nombres de las variables. Las claves se cargan sólo en el servidor. |

## Corte de SBS

SBS va primero: no escribe la rama `hermes-datos`. Hermes sí, y la comparte con su chequeo; se corta después de que el
registro salga de D1.

1. Completar las claves en el servidor y correr una prueba, que no publica:
   `sudo systemd-run --pty -p User=vintage -p EnvironmentFile=/etc/vintage/publicadores.secret /usr/local/lib/vintage/correr-sbs.sh prueba`
2. En un mismo PR: sacar los horarios de `vintage-nube.yml` y el relanzamiento por GitHub de
   `scripts/vintage-cloud/vigilancia.mjs`.
3. Esperar a que termine la última corrida de GitHub.
4. Encender: `sudo touch /etc/vintage/sbs-encendido && sudo systemctl enable --now vintage-sbs.timer vintage-sbs-fechas.timer`

Si algo se superpone, el candado de D1 deja publicar a uno solo.

**Volver atrás:** `sudo rm /etc/vintage/sbs-encendido`, esperar la corrida en curso y revertir el PR del paso 2.

## Mirar qué pasó

- Última corrida: `journalctl -u vintage-sbs -n 100`
- Próximos horarios: `systemctl list-timers 'vintage-*'`

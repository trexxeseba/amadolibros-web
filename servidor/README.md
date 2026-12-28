# Servidor de los publicadores de Amado Vintage

Un servidor (Hetzner, x64, Ubuntu 24.04) que corre los publicadores con systemd, en lugar de GitHub Actions.
Sólo Amado Vintage. `instalar.sh` deja todo instalado y **apagado**.

## Qué hay

| Archivo | Qué hace |
| --- | --- |
| `instalar.sh` | Paquetes, Node con suma fija, firewall (sólo SSH con llave), usuarios separados (`librerias` para el lector, `vintage` para los publicadores), servicios. Se puede repetir. |
| `correr-sbs.sh` | Una corrida de SBS, igual a la de `vintage-nube.yml`, siempre con la versión aprobada que tiene instalada el servidor, no con `main`. |
| `systemd/` | Servicio y horario de la subida (una por hora, o apenas termina la anterior) y de las fechas de madrugada. |
| `recibir-claves.sh` | Pase de las claves de GitHub al servidor con un candado de un solo uso. Lo maneja `windows/4-claves-publicadores.ps1`. |
| `publicadores.secret.example` | Nombres de las variables. Las claves se cargan sólo en el servidor. |

## Corte de SBS

SBS va primero: no escribe la rama `hermes-datos`. Hermes sí, y la comparte con su chequeo; se corta después de que el
registro salga de D1.

1. Pasar las claves con `windows/4-claves-publicadores.ps1` (nadie las escribe ni las ve) y correr la comprobación liviana,
   que no publica ni toca la conexión de SBS, así que convive con GitHub:
   `sudo systemd-run --wait --pipe -p User=vintage -p EnvironmentFile=/etc/vintage/publicadores.secret /usr/local/lib/vintage/correr-sbs.sh keepalive`
2. En un mismo PR: sacar los horarios de `vintage-nube.yml` y sus dos relanzamientos por GitHub: el de
   `scripts/vintage-cloud/vigilancia.mjs` y el de `scripts/guardian/guardian.mjs`.
3. Esperar a que termine la última corrida de GitHub.
4. Recién ahí, la prueba completa (el mismo comando con `prueba`): no publica, muestra las altas que haría y la memoria que
   usó. **Nunca antes:** la conexión de SBS es una sola y la prueba le pausaría la subida a GitHub. Con el candado tomado se
   niega a correr.
5. Encender: `sudo touch /etc/vintage/sbs-encendido && sudo systemctl enable --now vintage-sbs.timer vintage-sbs-fechas.timer`

Un cambio de `main` (también en `campaign.json`) llega a SBS recién cuando avanza `servidor-aprobado`.

Si algo se superpone, el candado de D1 deja publicar a uno solo.

**Volver atrás:** `sudo systemctl disable --now vintage-sbs.timer vintage-sbs-fechas.timer && sudo rm /etc/vintage/sbs-encendido`,
esperar la corrida en curso y revertir el PR del paso 2. Una subida suelta por GitHub: Actions, **Vintage publicador (nube)**, `publicar`.

## Mirar qué pasó

- Última corrida: `journalctl -u vintage-sbs -n 100`
- Próximos horarios: `systemctl list-timers 'vintage-*'`

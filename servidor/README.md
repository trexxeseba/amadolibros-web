# Servidor de los publicadores de Amado Vintage

Un servidor (Hetzner, x64, Ubuntu 24.04) que corre los publicadores con systemd, en lugar de GitHub Actions.
Sólo Amado Vintage. `instalar.sh` no enciende publicadores: sólo se encienden los de `encendidos`, después de una prueba.

## Qué hay

| Archivo | Qué hace |
| --- | --- |
| `instalar.sh` | Paquetes, Node con suma fija, firewall (sólo SSH con llave), usuarios separados (`librerias` para el lector, `vintage` para los publicadores), servicios. Se puede repetir. |
| `correr-sbs.sh` | Una corrida de SBS, igual a la de `vintage-nube.yml`, siempre con la versión aprobada que tiene instalada el servidor, no con `main`. |
| `encendidos` | Qué publicadores están encendidos en el servidor. |
| `estrenar-sbs.sh` | Comprueba cada versión nueva y enciende o apaga según `encendidos`. |
| `systemd/` | Servicio y horario de la subida (una por hora, o apenas termina la anterior) y de las fechas de madrugada. |
| `recibir-claves.sh` | Pase de las claves de GitHub al servidor con un candado de un solo uso. Lo maneja `windows/4-claves-publicadores.ps1`. |
| `respaldar-version.sh` | Respaldo de la versión aprobada instalada, fuera de GitHub: un paquete por versión en `/var/lib/vintage-respaldo`, con su suma. |
| `restaurar-version.sh` | Restaura una versión desde un paquete, sin GitHub. Comprueba la suma antes de tocar nada. |
| `respaldo-externo` | Bucket de R2 para la copia externa del respaldo. Vacío = apagada. |
| `publicadores.secret.example` | Nombres de las variables. Las claves se cargan sólo en el servidor. |

## Corte de SBS

SBS va primero: no escribe la rama `hermes-datos`. Hermes sí, y la comparte con su chequeo; se corta después de que el
registro salga de D1.

1. Pasar las claves con `windows/4-claves-publicadores.ps1` (nadie las escribe ni las ve).
2. Con cada versión nueva el servidor hace solo una comprobación liviana (`keepalive`): no publica ni toca la conexión de SBS,
   así que convive con GitHub. El resultado se ve en el paso "Estado del servidor" de **Vintage latido de la campaña**.
3. Con esa comprobación en `bien`, en un mismo PR: sacar los horarios de `vintage-nube.yml` y sus dos relanzamientos por GitHub
   (`scripts/vintage-cloud/vigilancia.mjs` y `scripts/guardian/guardian.mjs`), y agregar la línea `sbs` en `encendidos`.
4. Esperar a que termine la última corrida de GitHub y llevar esa versión a `servidor-aprobado`. El servidor corre la prueba
   completa, que no publica, y enciende sólo si salió bien. **La prueba nunca va con GitHub publicando:** la conexión de SBS es
   una sola y le pausaría la subida. Con el candado tomado espera y reintenta a los diez minutos.

Un cambio de `main` (también en `campaign.json`) llega a SBS recién cuando avanza `servidor-aprobado`.

Si algo se superpone, el candado de D1 deja publicar a uno solo.

**Volver atrás:** revertir el PR del paso 3 y llevarlo a `servidor-aprobado`: saca `sbs` de `encendidos` y el servidor lo apaga
sin cortar la corrida en curso. Una subida suelta por GitHub: Actions, **Vintage publicador (nube)**, `publicar`.

## Vigía de denuncias

`vigia` en `encendidos`: el mismo programa de `vintage-vigia.yml`, cada 10 minutos. No depende de SBS. Se enciende si su primera
vuelta sale bien. Si pasa 45 minutos sin una lectura buena, avisa por mail **Vintage latido de la campaña**, que corre fuera del
servidor. Mientras los dos estén encendidos no se pisan: cada denuncia se anota una sola vez en la base.

**Volver atrás:** sacar `vigia` de `encendidos` y llevarlo a `servidor-aprobado`, con el horario de `vintage-vigia.yml` puesto.

## Respaldo de la versión aprobada

Después de cada instalación que terminó bien, `seguir-version.sh` llama a `respaldar-version.sh`. Queda en
`/var/lib/vintage-respaldo` un paquete por versión (`<commit>.bundle`, unos 45 MB), su suma (`<commit>.bundle.sha256`), la lista
`versiones` y una copia de `restaurar-version.sh`. Se conservan las últimas 5. El paquete trae sólo lo que está en git en ese
commit: las claves de `/etc/vintage` no viajan, y si el árbol trae un archivo con nombre de credencial no se arma.
Si el respaldo falla, la instalación no cambia: queda anotado en `servidor_estado` (`respaldo_version`) y se reintenta a la hora.

**Copia externa (apagada):** una línea con el nombre de un bucket de R2 en `respaldo-externo`, llevada a `servidor-aprobado`.
Sube con la credencial de Cloudflare que el servidor ya tiene, vuelve a bajar el paquete y compara la suma. Si esa credencial
no tiene permiso de R2 queda anotado `fallo_externo http_403` y el respaldo del disco sigue igual.

**Restaurar sin GitHub** (no instala ni enciende nada; al terminar muestra los pasos que siguen):

- En el servidor: `sudo bash /var/lib/vintage-respaldo/restaurar-version.sh <commit> --pisar`. Lo que había queda en
  `/opt/amadolibros-web.anterior-<fecha>`. Sin `--pisar` no toca una carpeta con contenido.
- En un servidor nuevo, desde R2: `restaurar-version.sh <commit completo> --externo <bucket>`, con `CLOUDFLARE_ACCOUNT_ID` y
  `CLOUDFLARE_ADMIN_API_TOKEN` en el entorno. O bajar los dos archivos desde el panel de Cloudflare y pasar el `.bundle`.
- La copia que usa SBS (`/var/lib/vintage/sbs/repo`) se restaura igual con `--destino`, y después
  `chown -R vintage:vintage`. Node y los paquetes del sistema los baja `instalar.sh` (nodejs.org y Ubuntu, no GitHub).

**Volver atrás:** revertir el PR y llevarlo a `servidor-aprobado`. Los paquetes ya hechos quedan en el disco; se borran con
`rm -r /var/lib/vintage-respaldo`.

## Mirar qué pasó

- Última corrida: `journalctl -u vintage-sbs -n 100`
- Próximos horarios: `systemctl list-timers 'vintage-*'`
- Respaldos: `cat /var/lib/vintage-respaldo/versiones` y `journalctl -u vintage-version | grep Respaldo`

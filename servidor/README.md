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

## Listas del filtro: copia local (apagada)

El vigía y la corrida de SBS bajan las listas del filtro de propiedad intelectual del repositorio privado en cada arranque; si
no contesta, no arrancan. `scripts/lib/ip-risk-copia.mjs` permite seguir con la última copia buena guardada en la máquina.
**Viene apagada**: sin `IP_RISK_COPIA_LOCAL=1` en el archivo de variables de los publicadores todo es como siempre.

- Sirve para **vigilar y cuidar el token**, nunca para publicar: SBS con copia cuida el token, vigila y se corta
  (`listas_pi_copia_local_no_publica`). Ningún otro programa la usa.
- La descarga se intenta siempre primero. La copia entra si no hubo respuesta (sin red, tiempo de espera, 5xx, 429); una llave
  rechazada no se tapa. Copia rota, cortada o vencida: no arranca, como hoy.
- `IP_RISK_COPIA_LOCAL_MAX_HORAS`: antigüedad máxima. Las unidades `vintage-vigia.service` y `vintage-sbs.service` la traen en
  **72**, a la vista (el programa solo usa 24; tope 168). Esa línea no enciende nada. El límite es inclusivo: a las 72 horas
  exactas vale, un instante después no.
- Con la copia, a Mercado Libre sólo se le puede cerrar, borrar o pausar una publicación (lo que hace el vigía ante una
  denuncia). Reactivar, crear o cambiar se rechaza antes de salir (`soloRetirar`).
- Carpeta: `/var/lib/vintage/listas-pi` (`IP_RISK_COPIA_LOCAL_DIR`). La crea la corrida de SBS; el vigía puede escribir sólo ahí.
- Queda a la vista en `servidor_estado`, claves `listas_pi_vigia` y `listas_pi_sbs`: `al_dia copia_guardada`,
  `copia_local edad_h:13 max_h:72`, `sin_listas copia_vencida ...`, `sin_listas sin_copia`.
- Avisa el propio servidor por mail (la vigilancia corre en GitHub y puede no estar): uno al entrar en contingencia, uno al
  quedarse sin listas y uno al recuperarse. Lo ya avisado se guarda en `aviso.json`, al lado de la copia; si no se puede
  escribir, no se manda nada. Un mail que no sale se reintenta hasta 3 veces.

**Volver atrás:** sacar la variable. La carpeta se puede borrar; no guarda ninguna llave.

## Mirar qué pasó

- Última corrida: `journalctl -u vintage-sbs -n 100`
- Próximos horarios: `systemctl list-timers 'vintage-*'`

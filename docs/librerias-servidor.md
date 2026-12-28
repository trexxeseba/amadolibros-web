# Librerías en el servidor

Mudanza de la lectura de catálogos de librerías (12 tiendas) de GitHub Actions al servidor de Hetzner. La lectura es
el 80 % de los minutos que hoy gasta GitHub y no toca Mercado Libre: solo lee las webs de las librerías y guarda en
la base. El control de stock de lo publicado (`vintage-librerias-stock.yml`) **no** se muda acá:
usa lo que el servidor deja leído en la base.

Estado al 28/12/2026: **las 12 tiendas** están en `scripts/librerias/corre-en.mjs`. GitHub las saltea.

## Piezas

| Pieza | Qué hace |
| --- | --- |
| `scripts/librerias/corre-en.mjs` | Lista de tiendas que lee el servidor. Las demás siguen en GitHub. |
| `scripts/librerias/servidor.mjs` | Un solo servicio para todas las tiendas mudadas. España: hasta 80 min cada 6 h. Argentina: hasta 25 cada 8 h, con 10 minutos entre una y otra (tres a la vez como máximo). La pausa entre pedidos a cada web no cambia. |
| `worker-librerias/` | Acceso limitado en Cloudflare. El servidor solo puede hacer lo que hace el lector; no puede mandar consultas propias ni tocar otra tabla. |
| `scripts/librerias/catalogo-remoto.mjs` | El lector guardando por ese acceso en vez de ir directo a la base. |
| `servidor/systemd/vintage-librerias.service` | El servicio. No arranca sin `/etc/vintage/librerias-encendido`. Se reinicia una vez por semana. |
| `servidor/seguir-version.sh` | El servidor sigue la rama `servidor-aprobado`, no `main`. |

## Garantías

- **Una web que contesta "no existe" a todo no agota el catálogo.** Con diez seguidos el lector corta (`la_web_dijo_404`),
  salvo en las tiendas con fichas numeradas, donde es normal.
- **Un solo lector por tienda.** El turno lo da la base (`librerias_turnos`). Si GitHub y el servidor coinciden, lee
  uno solo. Además, el acceso solo le da turno al servidor para las tiendas de `corre-en.mjs`.
- **El avance sobrevive a un reinicio.** Qué se leyó y qué falta está en la base. Las vueltas salen del reloj: un
  reinicio retoma la misma vuelta con el tiempo que le queda.
- **El servidor no tiene la clave de la base.** Tiene una llave que solo sirve para el acceso de librerías. Si se
  pierde, lo peor que puede pasar es que alguien ensucie fichas de librerías. Se cambia con un comando.
- **Cada lectura cuenta una vez.** Cada lectura viaja con su número. Si la red corta y el servidor reintenta, el
  acceso la guarda una sola vez; una lectura vieja no pisa a una más nueva. El control de stock pausa con dos lecturas
  iguales seguidas: un reintento no puede fabricar la segunda.
- **Sólo escribe quien tiene el turno.** El acceso rechaza guardar si la tienda no está mudada o el turno no es del
  lector que escribe, comprobado en la misma escritura. El turno del servidor dura 90 minutos y se renueva con cada
  señal de vida; cada arranque del servicio usa un nombre nuevo.
- **El acceso no cambia tablas.** Las crea y modifica el lector de GitHub, con la clave de la base. Después de un cambio
  de tablas tiene que correr una lectura de GitHub antes de publicar el acceso.
- **Sin puertos abiertos.** El servidor solo sale a buscar: a las webs de las librerías, a GitHub y al acceso.
- **Registros sin claves.** El servicio escribe un resumen por lectura y, si falla, el motivo. Nunca la llave.
- **Una tienda colgada reinicia el servicio.** Si una lectura no termina en su tiempo máximo, el servicio suelta los
  turnos de todas las tiendas y sale con error; systemd lo arranca de nuevo a los dos minutos y retoma todas. Lo mismo,
  sin error, cuando systemd lo detiene o lo reinicia por una versión nueva.
- **Señal de vida.** `GET /salud` contesta 200 sólo si cada tienda mudada la está leyendo el servidor ahora, o su
  última lectura fue del servidor, terminó sin problema y no pasó más de una vuelta y una hora. Si la web cortó, leyó
  otro lector, el lector murió sin cerrar o está atrasada, contesta 503. No nombra tiendas ni da tiempos: el detalle se
  pide con la llave (operación `estado`). El monitor de afuera pide `/salud?esperadas=gestalt,...` con las tiendas que
  espera: si alguna no está mudada, también da 503.
- **Aviso automático.** Cada 15 minutos el acceso le manda a Healthchecks.io "bien" o "falla" según la señal de vida. Si
  deja de mandar, Healthchecks avisa por el silencio. Dirección en el secreto `LIBRERIAS_AVISO_URL`; sin ella no manda nada.

## Pasos para encender (cada uno con el OK de Seba)

Hechos el 27/12/2026: el cambio está en `main`, existe la rama `servidor-aprobado` y el acceso está publicado en
Cloudflare (sin llave: contesta "apagado").

1. **Llave del servidor**, en la computadora de Seba (Windows), parado en la carpeta del proyecto:
   `powershell -ExecutionPolicy Bypass -File servidor\windows\1-llave-ssh.ps1`
   Muestra y copia la parte pública. Esa línea se le pasa a Claude; la privada no sale de la computadora.
2. **Llevar estos archivos a `servidor-aprobado`** y **crear el servidor de nuevo** con esa parte pública y
   `servidor/arranque.yml`. Queda todo instalado y apagado, siguiendo `servidor-aprobado`.
3. **Llave de librerías**, en la computadora de Seba:
   `powershell -NoProfile -ExecutionPolicy Bypass -File servidor\windows\2-llave-librerias.ps1 -Servidor <dirección> -Acceso <https://...workers.dev>`
   Inventa la llave, la deja aparte en el servidor (`servidor/cargar-llave.sh`), la carga en Cloudflare, y el servidor
   la prueba y recién ahí la empieza a usar. No la muestra. Al terminar, el lector queda prendido y en
   espera: sin tiendas en `corre-en.mjs` no lee nada. Si se corta a mitad, se corre de nuevo entero. La primera
   vez abre el navegador para entrar a Cloudflare. El servidor ya tiene que tener esta versión.
4. **Pasar la primera tienda:** un PR que la agrega a `corre-en.mjs`, mergeado y llevado a `servidor-aprobado`; publicar
   de nuevo el acceso (workflow "Publicar acceso de librerías"). El servidor la toma solo en unos 5 minutos.
5. **A los 3 días**, si la web de esa tienda no rechazó pedidos y `/salud?esperadas=<tienda>` estuvo en 200, pasar las siguientes.

Para mirar el servidor sin cambiar nada: `servidor\windows\3-estado.ps1 -Servidor <dirección>`.

## Volver a GitHub

Sacar la tienda de `corre-en.mjs` y mergear. Desde la siguiente corrida de `librerias-lectura.yml` la vuelve a leer
GitHub; el turno de la base evita que lean los dos a la vez. Después se publica el acceso y se lleva el cambio a
`servidor-aprobado` para que el servidor deje de pedirla. Para frenar todo de golpe: borrar la llave en Cloudflare
(`wrangler secret delete LIBRERIAS_TOKEN`); el acceso deja de atender y el servidor queda esperando.

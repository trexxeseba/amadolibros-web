# Librerías en el servidor

Mudanza de la lectura de catálogos de librerías (12 tiendas) de GitHub Actions al servidor de Hetzner. La lectura es
el 80 % de los minutos que hoy gasta GitHub y no toca Mercado Libre: solo lee las webs de las librerías y guarda en
la base. El control de stock de lo publicado (`vintage-librerias-stock.yml`) **no** se muda acá.

Estado: **apagado**. Ninguna tienda está mudada (`scripts/librerias/corre-en.mjs` vacío), el acceso de Cloudflare no
está publicado y el servidor está apagado.

## Piezas

| Pieza | Qué hace |
| --- | --- |
| `scripts/librerias/corre-en.mjs` | Lista de tiendas que lee el servidor. Las demás siguen en GitHub. |
| `scripts/librerias/servidor.mjs` | Un solo servicio para todas las tiendas mudadas. España: hasta 320 min cada 6 h. Argentina: hasta 100 cada 8 h. La pausa entre pedidos a cada web no cambia. |
| `worker-librerias/` | Acceso limitado en Cloudflare. El servidor solo puede hacer lo que hace el lector; no puede mandar consultas propias ni tocar otra tabla. |
| `scripts/librerias/catalogo-remoto.mjs` | El lector guardando por ese acceso en vez de ir directo a la base. |
| `servidor/systemd/vintage-librerias.service` | El servicio. No arranca sin `/etc/vintage/librerias-encendido`. Se reinicia una vez por semana. |
| `servidor/seguir-version.sh` | El servidor sigue la rama `servidor-aprobado`, no `main`. |

## Garantías

- **Un solo lector por tienda.** El turno lo da la base (`librerias_turnos`). Si GitHub y el servidor coinciden, lee
  uno solo. Además, el acceso solo le da turno al servidor para las tiendas de `corre-en.mjs`.
- **El avance sobrevive a un reinicio.** Qué se leyó y qué falta está en la base. Las vueltas salen del reloj: un
  reinicio retoma la misma vuelta con el tiempo que le queda.
- **El servidor no tiene la clave de la base.** Tiene una llave que solo sirve para el acceso de librerías. Si se
  pierde, lo peor que puede pasar es que alguien ensucie fichas de librerías. Se cambia con un comando.
- **Sin puertos abiertos.** El servidor solo sale a buscar: a las webs de las librerías, a GitHub y al acceso.
- **Registros sin claves.** El servicio escribe un resumen por lectura y, si falla, el motivo. Nunca la llave.
- **Señal de vida.** `GET /salud` del acceso contesta 200 si todas las tiendas mudadas dieron señal en las últimas
  9 horas y 503 si alguna está callada. Es lo que mira el monitor de afuera.

## Pasos para encender (cada uno con el OK de Seba)

1. **Mergear** este cambio. No enciende nada.
2. **Crear la rama `servidor-aprobado`** desde `main`.
3. **Publicar el acceso** en Cloudflare: `npx wrangler deploy --config worker-librerias/wrangler.toml`. Sin llave no
   atiende a nadie.
4. **Crear la llave** en la computadora de Seba y cargarla en los dos lados, sin que pase por ningún chat:
   - en Cloudflare: `npx wrangler secret put LIBRERIAS_TOKEN --config worker-librerias/wrangler.toml`
   - en el servidor: en el archivo de acceso de librerías, junto con la dirección del acceso.
5. **Reinstalar el servidor desde cero**, con la llave SSH pública de Seba y siguiendo `servidor-aprobado`.
6. **Pasar la primera tienda:** un PR que la agrega a `corre-en.mjs`, mergeado y llevado a `servidor-aprobado`. Publicar
   de nuevo el acceso (lee esa misma lista). Encender el servicio en el servidor.
7. **A los 3 días**, si la web de esa tienda no rechazó pedidos y `/salud` estuvo en 200, pasar las siguientes.

## Volver a GitHub

Sacar la tienda de `corre-en.mjs` y mergear. Desde la siguiente corrida de `librerias-lectura.yml` la vuelve a leer
GitHub; el turno de la base evita que lean los dos a la vez. Después se publica el acceso y se lleva el cambio a
`servidor-aprobado` para que el servidor deje de pedirla. Para frenar todo de golpe: borrar la llave en Cloudflare
(`wrangler secret delete LIBRERIAS_TOKEN`); el acceso deja de atender y el servidor queda esperando.

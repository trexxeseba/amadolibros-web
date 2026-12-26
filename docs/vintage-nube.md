# Publicador de Amado Vintage en la nube

Reemplaza a la PC (`scripts/vintage_autorun.py` + tarea `AmadoVintagePublisher`). Publica
**sólo en Amado Vintage (seller 2341378249)**, nunca en Amado Libros (440298103).

- Workflow: **Vintage publicador (nube)** (`.github/workflows/vintage-nube.yml`).
- Código: `scripts/vintage-cloud/run.mjs`. Usa el mismo motor que la PC
  (`scripts/vintage-local/engine.mjs`, `renew.mjs`, `stock-sync.mjs`), así que las mismas
  guardas siguen valiendo: reserva por ISBN en D1, lectura de cada alta, piso de precio,
  18 días de disponibilidad, una creación por vez.

## Qué dependía de la PC y dónde quedó

| Antes (PC) | Ahora (nube) |
| --- | --- |
| Usuario y clave de SBS en `private/sbs.json` | Secretos de GitHub `SBS_EMAIL` y `SBS_PASSWORD`. El portal de SBS responde desde GitHub (probado el 05/11/2026: login 200). |
| `VINTAGE_RENEW_SECRET` en `private/renew-secret.txt` | Ya no hace falta: cada corrida genera una clave al azar, guarda su hash en D1 (`ml_vintage_cloud_keys`, vence en 4 h) y la borra al terminar (`scripts/vintage-cloud/key.mjs`). El sitio la acepta igual que el secreto. Quien puede escribir en D1 ya tiene los tokens de Mercado Libre, así que no abre nada nuevo. |
| Token de Mercado Libre pedido por la PC | Lo sigue renovando Cloudflare (`functions/_shared/meli-vintage-token.js`). La acción nueva `keepalive` de `/operations/vintage-renew` lo rota si le quedan menos de 3 horas; el workflow la llama cada 2 horas, aun en prueba o apagado, para que Precio Ganador lo encuentre vigente. Nunca devuelve el token. |
| SQLite local (`publisher.sqlite`) | Se arma de cero en cada corrida con lo que devuelve el servidor (recibos, inventario, identificadores). La reserva por ISBN ya estaba en D1. El estado de pausas (qué pausamos nosotros y desde cuándo falta un libro) se guarda en D1, tabla `ml_vintage_cloud_stock_sync`. |
| Proceso largo con la PC despierta | Corridas cortas cada 2 horas (`37 1-23/2 * * *`, hora UTC), con tope de minutos. |
| Tarea programada y vigía de Windows | GitHub Actions. Con `"ejecutor": "nube"` la PC queda en espera sola: no renueva, no sincroniza, no publica. |

Las altas que quedaron dudosas en otra corrida se reconcilian por SKU como siempre. Como no
se sabe qué precio se envió (y Precio Ganador puede haberlo cambiado), en ese caso se verifica
la identidad del alta (vendedor, ISBN, moneda, piso de 1.200, 18 días) y no el precio exacto.

## Llaves (`scripts/vintage-local/campaign.json`)

```json
{
  "target_total": 80000,
  "ejecutor": "nube",
  "nube": { "modo": "real", "tanda": 1000, "tope_diario": 8000, "minutos": 50, "intervalo_ms": 250, "clasificadores": 4 }
}
```

- `ejecutor`: `pc` o `nube`. Decide quién publica; nunca los dos a la vez.
- `nube.modo`: `prueba` (default), `real` o `apagado`.
- Publica de verdad **sólo** con `"ejecutor": "nube"` y `"modo": "real"` a la vez.
- `tanda`: altas máximas por corrida (tope duro 1.000). `tope_diario`: altas por día de
  Montevideo, contando todas las del día (tope duro 10.000, el mismo del servidor). `minutos`: tiempo máximo del motor.
- `target_total`: meta total de la campaña, igual que en la PC.

Para correr a mano: Actions, **Vintage publicador (nube)**, *Run workflow*:

| Acción | Qué hace | ¿Toca Mercado Libre? |
| --- | --- | --- |
| `numeros` | Baja la lista de SBS, la carga en D1 y cuenta: con stock, publicados, candidatos, precios. | No |
| `prueba` | `numeros` + qué pausaría o reactivaría + 5 altas preparadas con título y precio. | Sólo lecturas (GET). Nunca `POST /items`. |
| `clasificar` | Revisa candidatos en paralelo (`nube.clasificar`: 4 a la vez, una consulta cada 0,25 s) y los deja validados, con la publicación preparada, o descartados con su motivo. Sirve para medir y deja trabajo hecho para la próxima publicación. | Sólo lecturas. Nunca `POST /items` ni reservas. |
| `publicar` | Pausa lo agotado, reactiva lo que volvió y publica una tanda. Con `nube.clasificadores` mayor a 0, los clasificadores trabajan al lado y el publicador toma primero los validados. | Sí. Exige las dos llaves. |
| `keepalive` | Sólo mantiene vigente el token. | Sólo la renovación del token |

El resultado queda en el resumen de la corrida y en el artefacto `vintage-nube-<id>`
(`reporte.md` y `reporte.json`, sin claves ni tokens).

## Clasificador

El publicador revisaba un candidato por vez y 4 de cada 5 se descartan (categoría que no es libro,
ISBN distinto, sin ficha, stock dudoso). El clasificador (`classify` en
`worker-sync/publication-engine.js`) hace los mismos controles que el publicador hasta preparar la
publicación, en paralelo y sin reservar ni crear. El publicador toma primero los `validated`; si el
precio no cambió reusa lo preparado y sólo vuelve a mirar el SKU, reserva el ISBN en el servidor y
crea. Las altas siguen saliendo de a una: el riesgo de duplicar no cambia. El clasificador escribe
sólo si el trabajo sigue pendiente y el publicador no toma un candidato que se esté clasificando.

## Avisos por mail

Después de cada corrida, `scripts/vintage-cloud/aviso.mjs` manda (con Resend, al mismo destinatario
que Precio Ganador):

- **Cierre del día**: la primera corrida después de la medianoche de Montevideo avisa cuántas altas
  hubo el día anterior y el total de la campaña. Una vez por día.
- **Alarma**: si la corrida falló, o si publicó 0 sin haber llegado al tope diario. Como mucho una
  cada 3 horas por motivo.

Lo avisado queda en D1 (`ml_vintage_cloud_alerts`).

## Convivencia con Precio Ganador

La subida va siempre primero (Seba, 23/12/2026). No mira a Precio Ganador ni lo espera. El publicador **no toca precios**:
la sincronización corre en modo `stock_only` y el precio de cada alta sale de la política aprobada.

Precio Ganador (`precio-ganador/src/turno.mjs` y `chico.mjs`) es el que cede:

- **Arranca** sólo si la subida ya completó el tope del día o no le quedan pendientes, si no está corriendo y si no hay una
  pausa por "demasiados pedidos". Mira cada hora, de 09:07 a 22:07. Si ese día la subida no llega al tope, no corre.
- **Antes de cada libro** vuelve a mirar. Si la subida arrancó, termina ese libro, guarda por dónde iba y suelta el turno.
- **Cupo**: 9 minutos y 1.200 consultas por tanda, 2.000 por día (la subida usa unas 37.000 para 800 libros).
- **Un 429** corta la tanda y lo frena una hora.
- **20 libros seguidos sin poder leer la competencia** (403) también la cortan. El libro queda en la lista: el bloqueo va y viene.
- Cada cambio se anota en D1 (`vintage_pg_cambios`) antes de mandarlo: si la corrida se corta, el precio original no se pierde.
- Si D1 no contesta, no corre. La subida sí.

**Medición** (`scripts/vintage-cloud/medicion.mjs`): cada corrida de la subida deja en `reporte.json`, bajo `medicion`, las
consultas por tarea y ruta (hechas, repetidas, rechazadas, negadas, fallidas), qué rechazos fueron de Mercado Libre y cuáles
propios, cuánta espera pidió Mercado Libre y cuánta pusimos nosotros, y qué parte de las esperas del motor cubre la pausa común
(`pausa_comun`) o agrega el motor (`agregada_por_el_motor`). Sólo conteos: el reporte es público.

**Lecturas guardadas** (`scripts/vintage-local/lecturas.mjs`, sólo con `robusto: true`): dentro de una corrida, la búsqueda y la
lectura de una ficha se reutilizan 10 minutos y las comisiones una hora. Las ofertas de otros vendedores se dejan de pedir tras
tres negativas seguidas. Duplicados, identidad de la cuenta y publicaciones se consultan siempre. `medicion.evitadas` dice cuántas
consultas se ahorraron.

`vintage-latido.yml` mira cada 15 minutos: con 30 minutos de atraso frena Precio Ganador, relanza la subida y manda un mail.
El parte de las 07:00 trae subidos, pendientes, precios cambiados y choques. Un choque es una tanda y una subida en marcha
a la vez más de un minuto; la cuenta de 7 días sin choques empieza el 24/12/2026.

**Apagado desde el 23/12/2026** (Seba) mientras se estabiliza la subida: no baja, sube ni reajusta precios, y los ya cambiados
quedan como están. Interruptor: `precio-ganador/modo.json`, `"vintage": "apagado"`; para prenderlo, `"real"`. No toca la subida.

## Secretos en GitHub

Sólo dos, los del portal de SBS. Se cargan en
https://github.com/trexxeseba/amadolibros-web/settings/secrets/actions/new, uno por vez:

1. Name `SBS_EMAIL`, Secret: el usuario de ag.sbs.com.ar (el de `private\sbs.json` en la PC).
2. Name `SBS_PASSWORD`, Secret: su clave.

Los de Cloudflare ya estaban. Sin los de SBS, el workflow igual mantiene vivo el token de Vintage.

## Cómo se prende, paso a paso

1. Seba carga los dos secretos de SBS.
2. Corrida `prueba` a mano: se revisan los números y las 5 altas de muestra.
3. Con el OK de Seba: `"ejecutor": "nube"` y `"modo": "real"` en `campaign.json`, mergear.
   Desde ahí cada 2 horas publica una tanda, con el tope diario. La PC, si está prendida,
   toma el cambio con su `git pull` y queda en espera.
4. Con unos días andando: desinstalar la tarea de Windows (`schtasks /Delete /TN AmadoVintagePublisher /F`).

Para frenar: `"modo": "apagado"` (o `"prueba"`), o desactivar el workflow en Actions.
Para volver a la PC: `"ejecutor": "pc"`.

## Vintage en amadolibros.com

Desde el 23/12/2026 (Seba) la web ofrece libros de Vintage **por encargo**, con el precio de venta de Vintage más 20 %.

- `scripts/vintage-cloud/web.mjs` (workflow `vintage-web.yml`, cada 4 horas) arma la tabla `vintage_web` de D1. En Mercado Libre
  solo lee. `CUPO` fija el máximo (6.000 desde el 24/12/2026, pedido de Seba: hasta 1.500 entra cualquier libro bueno y de ahí en más solo los que
  tienen sinopsis y editorial). Cada corrida recorre un tramo distinto de 2.500 publicaciones y anota en `vintage_web_sondeo` las que no
  tienen sinopsis, para no volver a consultarlas por 30 días. `AUMENTO` fija el recargo. Los libros publicados desde librerías usan la sinopsis que guardó su lectura
  (`sinopsisDeLibrerias`), sin consultar a Mercado Libre, y entran sin esperar su tramo.
- `functions/_shared/vintage-web.js` la lee para el catálogo, el buscador, la ficha, la tapa y `/sitemap-books-encargo.xml`.
- Se piden por WhatsApp: no entran al carrito ni al cobro.
- No se cargan los que ya están en la web con el mismo ISBN ni los que frena el filtro.
- Si un libro deja de venderse, o pasan 36 horas sin leerlo, se muestra "a consultar", sin precio y fuera del sitemap.
- Google: se ofrecen para indexar solo las fichas con sinopsis (200 caracteres o más) y editorial. Antes de volver a subir `CUPO`, mirar en
  Search Console el sitemap de encargo: seguir si se indexó el 70 % o más a las 3 o 4 semanas.
- Agrícola Jerez (Seba, 23/12/2026): lo que `hermes-publicar.yml` publica con `fuente: jerez` entra a la web además del tope de `CUPO`, con la
  sinopsis de `hermes-monitor/data/jerez-2026-12-23.json` y los mismos controles. Es una tanda de prueba que se lanza a mano y no está en
  "todo". El stock lo controla una vez por día
  `hermes-monitor/jerez-stock.mjs` (workflow `vintage-jerez-stock.yml`): pausa en Vintage lo que Jerez ya no tiene; no reactiva ni toca precios.
- Para sacarlos de la web: vaciar la tabla `vintage_web` y desactivar el workflow.

## Motor robusto (23/12/2026)

Un límite de pedidos, un corte o un error pasajero no tira abajo la subida: espera, repite y, si sigue, queda
`reprogramado` y continúa en la próxima hora.

- **Interruptor:** `campaign.json` → `nube.robusto`. En `false` vuelve el motor anterior y se apaga el ritmo compartido.
- **Ritmo compartido** (`ritmo.mjs`, tabla `vintage_ritmo`): los workflows de Vintage lo cargan con `NODE_OPTIONS` y
  `VINTAGE_RITMO` (`subida`, `resto`, `seguridad`). Un "demasiados pedidos" pausa a todos el tiempo que pide Mercado Libre.
  Con la subida activa, el resto usa lo que sobra. No toca el código que comparte Amado Libros.
- **Fallas pasajeras** (`pasajeros.mjs`): hasta 4 intentos por corrida (20 s, 1 min y 3 min de espera).
- **Cola** (`cola.mjs`, tabla `vintage_cola`): qué libros están en proceso, publicados o apartados, con su motivo.
- **Altas sin confirmar:** las que Mercado Libre rechazó por exceso de pedidos vuelven a la cola; antes de crear se busca
  el libro por SKU. Las demás, tras 8 búsquedas, se apartan y se revisan una vez por semana.
- **Una corrida a la vez** (`corridas.mjs`, tablas `vintage_candado` y `vintage_corridas`).
- **Vigilancia** (`vigilancia.mjs`, `vintage-latido.yml`): si no arrancó o no terminó, la relanza; avisa por mail sólo
  cuando hay que mirarlo.
- **Resumen:** en el parte de las 07:00, con la cuenta "en observación, día X de 7" (`scripts/partes/vintage-subida.mjs`).
- **Pruebas:** corren en el PR (`functions/__tests__/vintage-robusto.test.js`), ya no antes de cada subida.

# Cómo se mide la visibilidad

Cinco mediciones automáticas, cada lunes, más el control mensual de ocho
preguntas que se hace a mano en ChatGPT y Gemini. Ninguna cambia nada del sitio.

## Qué se mide solo

El flujo "Visibilidad (medición semanal)" corre los lunes y también se puede
lanzar a mano desde GitHub, pestaña Actions. Deja las tablas en el
resumen de la corrida y en un archivo descargable que se guarda 90 días.

| Tabla | De dónde sale | Comando |
|---|---|---|
| Visitas de robots de asistentes y buscadores, con cuántas se respondieron y cuántas se frenaron | Analítica de Cloudflare, lectura | `node scripts/visibilidad/robots-ia.mjs` |
| Personas que llegaron desde chatgpt.com, claude.ai, gemini, perplexity y copilot | Analítica del sitio | `node scripts/ga4-export.js` y después `node scripts/visibilidad/referidos-ia.mjs` |
| Puesto de amadolibros.com en Brave para las ocho preguntas | Brave, con clave | `node scripts/visibilidad/posicion-buscadores.mjs` |
| Control de las ocho preguntas en Claude: si nombra a Amado Libros, en qué lugar, con qué datos, qué buscó y qué sitios citó | Claude, con clave | `node scripts/visibilidad/control-claude.mjs` |

Cuando falta un acceso, la tabla dice "sin medir" y el motivo. Nunca se
completa un número que no se midió.

## Lo que falta para que quede completo

- **Brave.** Necesita una clave gratuita de Brave Search, guardada en GitHub
  como `BRAVE_API_KEY`. Hasta entonces la tabla sale "sin medir". Con la clave
  en la mano, el mismo comando sirve desde cualquier computadora.
- **Control en Claude.** Necesita una clave de la API de Claude, guardada en
  GitHub como `ANTHROPIC_API_KEY`. Cada corrida hace ocho preguntas con
  búsqueda web y tiene un costo chico por uso, que se ve en la consola de
  Anthropic después de la primera corrida. Hasta tener la clave sale "sin
  medir". La respuesta se parece mucho a la de la aplicación de Claude, sin
  ser idéntica: sirve para comparar una semana contra otra y para ver qué
  busca y qué sitios lee.
- **Bing.** Hoy no ofrece una forma automática de consultar resultados. Dos
  caminos: buscar las ocho preguntas a mano una vez por mes desde un navegador
  y anotar el puesto en el informe, o mirar en Bing Webmaster Tools las
  búsquedas por las que la web recibió clics.
- **Robots.** Cloudflare guarda pocos días de detalle en el plan actual. Si
  algún día de la semana ya no está, la tabla lo anota como "sin dato". El
  panel de Cloudflare sigue siendo la referencia para el total semanal.

## Las ocho preguntas del control mensual

Están en `scripts/visibilidad/medicion.mjs`, una sola lista para el script y
para el control a mano:

1. Dónde comprar libros importados de España en Uruguay
2. Librerías que consiguen libros por encargo en Montevideo
3. Dónde conseguir un libro hoy en Montevideo
4. Dónde comprar Biblias Reina Valera en Montevideo con entrega en el día
5. Dónde comprar mazos de tarot y oráculos en Uruguay
6. Libros de psicología clínica importados en Uruguay
7. Cómo conseguir un libro agotado o descatalogado en Uruguay
8. Cuánto demora y cuánto cuesta traer un libro de España a Uruguay

Para cada asistente se anota: si nombra a Amado Libros, en qué lugar, y si
da bien el WhatsApp y la entrega en el día.

## Informe mensual

Una página por mes en esta carpeta, `informe-AAAA-MM.md`, con el mismo
esqueleto: qué se hizo, qué cambió, qué sigue. El primero es
`informe-2026-12.md`.

## En qué webs figura la librería

`scripts/visibilidad/figura-en-webs.mjs` revisa cada lunes las veinte webs de
`kit-altas.md` y anota "sí", "todavía no" o "sin medir". Lee la lista de socios
de la Cámara Uruguaya del Libro y consulta Wikidata y Wikipedia sin clave; el
resto se revisa buscando el nombre dentro de cada sitio con Brave. Una web que
no dejó leer queda "sin medir", nunca "todavía no".

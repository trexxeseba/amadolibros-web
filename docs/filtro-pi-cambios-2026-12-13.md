# Filtro de propiedad intelectual: cambios del 13/12/2026

Pedido de Seba el 13/12/2026. Este documento sólo describe el mecanismo; las listas de palabras, marcas y editoriales y la
historia de cada caso están en el repositorio privado (`filtro/` en amadolibros-privado).

| # | Cambio | Dónde |
|---|--------|-------|
| 1 | Se sacó el freno del vigía por lectura fallida o desactualizada. Si el vigía no puede leer, manda un mail de AVISO ("se sigue publicando") y NO corta la publicación. Sigue el freno por denuncia o infracción (sólo lo levanta Seba). | `scripts/vintage-cloud/vigia-pi.mjs`, `run.mjs`, `hermes-monitor/publicar.mjs` |
| 2 | El control de palabras corre siempre, en las dos cuentas (antes dependía de un interruptor que sólo estaba prendido para Vintage). | `worker-sync/publication-engine.js`, `publication-meli.js` |
| 3 | Libro digital o no confirmado como papel: no se publica, queda en la lista "en riesgo" (tabla `ml_vintage_en_riesgo`) y llega un mail por cada uno (tope de 30 por corrida, el resto en un resumen). Acción `listar_en_riesgo` en el workflow "Vintage nube". `EN_RIESGO_MAILS=off` apaga los mails. | `scripts/vintage-cloud/en-riesgo.mjs` |
| 4 | Si Mercado Libre marca una publicación, se elimina directo (cerrar y borrar), sin reactivarla. Las parecidas por editorial o patrón quedan pausadas y bloqueadas. | `scripts/vintage-cloud/vigia-pi.mjs` (`makeReact`, `eliminarItem`) |
| 5 | Las listas salieron del repositorio público: se cargan al arrancar desde el repositorio privado (`filtro/listas-pi.json`) con el secreto ESTADO_TOKEN. Si no se pueden cargar, el proceso se detiene; sin listas, el filtro no deja publicar nada. | `worker-sync/ip-risk-lists.js`, `scripts/lib/ip-risk-auto.mjs`, workflows |

Mails automáticos nuevos o cambiados: llevan arriba APP / PROYECTO / COMETIDO y abajo cómo desactivarlos o modificarlos.

## Pruebas
- Las pruebas del repositorio público usan una lista inventada (`worker-sync/__tests__/fixtures/listas-ficticias.js`).
- Las pruebas con palabras reales están en el repositorio privado (`filtro/pruebas-reales/`).
- Comprobación de equivalencia: las listas movidas dan el mismo resultado que el módulo anterior en más de 55.000 comparaciones.

## Cambio del 13/12/2026 (tarde): Cloudflare Pages y Worker conectados a las listas
- El motor de publicación (`worker-sync/publication-engine.js`, `publication-meli.js`) carga las listas antes de revisar (`worker-sync/ip-risk-env.js`). Cubre el piloto y la carga masiva de Vintage (Pages) y el Worker.
- Las baja del repo privado con la llave `IP_RISK_LISTS_TOKEN` (o `IP_RISK_LISTS_JSON` si algún día se carga el contenido directo; ojo: Cloudflare limita un secreto a 5 KB y el archivo pesa unos 11 KB).
- Los despliegues (`deploy.yml` y `deploy-worker-sync.yml`) le pasan a Cloudflare esa llave desde el secreto de GitHub `IP_RISK_LISTS_TOKEN`, o `ESTADO_TOKEN` si no existe. Si no hay ninguna, el filtro queda cerrado: no publica.

## Pendiente conocido
- El historial de git de este repositorio todavía contiene las listas anteriores (no se reescribió).

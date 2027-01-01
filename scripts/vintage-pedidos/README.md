# Seguimiento de ventas Vintage

Pedido de Seba del 17/12/2026: las ventas de Vintage vuelven a PEDIDOS para que Gaby
las siga, distinguidas por color (Canal = VINTAGE). El 15/12 se habían apagado porque
se confundían con las consultas de Amado Libros.

- Título: `publicación * ISBN * SKU * cliente`. Si falta un dato dice `sin ISBN` o `sin SKU`.
- La fila se crea completa en una sola escritura. Antes nacía solo con el número de venta
  y, si algo fallaba, quedaba una fila que parecía libre: así se mezclaron dos consultas.
- En filas existentes solo se corrigen el título (si sigue siendo el que cargó el proceso) y
  fecha, estado o precio vacíos. Si la fila tiene mensaje, cotización, cliente o foto, no se rellena.
- Si Mercado Libre cancela una venta que sigue en pago_total y sin compra anotada, pasa sola a CANCELADO.
  Si el libro ya se compró, el Estado no se toca.
- «Última modificación» ignora Título y Canal en las filas con ML Venta ID, para que el
  proceso no las mande arriba de todo en Pedidos nuevos.

Importa ventas pagadas de AMADO_VINTAGE desde el 09/11/2026 (hora de Uruguay)
en PEDIDOS AMADO LIBROS. La ampliación al 09/11 fue solicitada por Seba el 22/11 para cubrir los últimos 14 días calendario.
Solo se crean órdenes de libros (domain_id MLU-BOOKS) con MANUFACTURING_TIME positivo. Las filas ya vinculadas siguen actualizándose. Las ventas entregadas se crean como entregado; los artículos de stock y otras categorías se cuentan y excluyen. Cada corrida busca todas las ventas desde
ese inicio (dos pedidos) y consulta de a una sólo lo que hace falta: las nuevas, las que cambiaron y las que tienen un error;
de las que están en camino, el envío (enteras cada 6 horas); y de las cerradas, un turno por hora, para pasar por todas en menos de un día.
Las de stock, pasados 3 días, se miran una vez por día.
Si Mercado Libre pide bajar el ritmo (429), no insiste: termina bien y sigue en la próxima. Falla sólo si pasaron 6 horas sin
poder leer ninguna venta. "Última sincronización ML" es la última lectura entera de la venta. Si se alcanza un límite de
paginación, la corrida falla explícitamente en lugar de omitir ventas.

## Uso del equipo

Trabajar en la vista Pedidos nuevos. Estado, Responsable, Pedido en, Fecha compra,
Entrega estimada y Seguimiento para ML forman el resumen de la venta.
No se copian NOTAS completas. Estado venta ML y Estado envío ML son espejos
de ML; no reemplazan el estado operativo ni certifican compra al proveedor.

Una fila por orden, con todas sus líneas y cantidades. Precio (antes "Precio de venta", renombrado en Airtable) usa
total_amount de la orden en UYU, no neto liquidado. El ISBN sale de la publicación o del SKU. No se infiere teléfono,
dirección, fecha de despacho ni recepción. No se fusionan consultas por título.
No se modifican los importes manuales de registros existentes.

La nota empieza con [AMADO <orden>] y se mantiene por orden dentro del pack
cuando existe; sin pack se usa el recurso de notas de órdenes. El límite es
300 caracteres. Las notas manuales se conservan. Una nota propia borrada o
editada por alguien se marca para revisión en lugar de sobrescribirla.

## Ejecución

GitHub Actions: Ventas Vintage en PEDIDOS (vintage-ventas.yml), una vez por hora al minuto 17 UTC
(el servicio puede demorar las corridas). Funciona sin PC encendida.
PR: tests y consulta real de solo lectura. Main: push, cron y ejecución manual.
Una variable de repositorio VINTAGE_PEDIDOS_PAUSA=true pausa las escrituras.
Deshabilitar el workflow también lo detiene.

Se usan los secretos existentes AIRTABLE_TOKEN, CLOUDFLARE_ACCOUNT_ID y
CLOUDFLARE_ADMIN_API_TOKEN o CLOUDFLARE_API_TOKEN. El token de ML se lee de D1
mediante fuenteTokenD1; no se rota desde este proceso. /users/me debe confirmar
seller 2341378249 y sitio MLU antes de cualquier escritura.

El token de Airtable necesita data.records:read y data.records:write en la base
de pedidos. Los campos de sincronización se preparan previamente mediante el
conector Airtable. No se crean credenciales ni se amplían permisos automáticamente.

## Recuperación y límites

- Alta con control previo por ML Venta ID y concurrencia única del workflow.
- Antes de escribir notas: leerlas, buscar marcador e ID guardado, comprobar
  que no cambió el texto confirmado; después escribir y volver a leer.
- No se reintenta POST a ciegas. Si la respuesta se perdió, la siguiente
  corrida adopta una nota con marcador y contenido exactamente esperado.
- Los cambios humanos hechos durante la corrida se reenvían en la siguiente.
- Error por venta: queda en Sincronización ML. Fallo general: Actions falla.
- Solo se imprimen contadores y códigos de error. No se suben artefactos con
  información comercial ni datos de compradores.
- START es el inicio autorizado. Para ampliar el histórico se necesita una
  decisión explícita y cambiar esa constante.
- Actualmente es sondeo horario de API; no hay webhook de Mercado Libre
  ni un segundo importador de correo compitiendo por las mismas filas.

Validación: node --test scripts/vintage-pedidos/core.test.mjs

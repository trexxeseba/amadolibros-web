# Club Amado (fase 1)

Club de fidelidad de Amado Libros. Decidido por Seba el 2/12/2026.

## Reglas

- Moneda: amaditos. 1 amadito = $1.
- Cada compra suma 3 % la primera vez y 5 % desde la segunda. Se calcula sobre
  lo cobrado en libros (sin envío) y se redondea hacia abajo.
- 100 de bienvenida al entrar al club. Los clientes de antes (celulares de la
  planilla de WhatsApp y correos de pedidos web pagados) también los reciben.
- 100 por cumpleaños, una vez por año.
- Todo vence a los 12 meses. Al usar, se gastan primero los que vencen antes.
- En una compra se usa hasta el 25 % del total de libros, nunca más que el saldo.
- Se combinan con el 12 % por transferencia: los dos juntos llegan hasta el 25 %
  de los libros (Seba, 22/12/2026). Los amaditos valen completos y se recorta la
  transferencia. No se juntan con un premio de la Rueda o
  el Acertijo: si hay premio, gana el premio y los amaditos quedan guardados.
- Cuentan la web y WhatsApp. Mercado Libre queda afuera.
- Niveles: Lector y Coleccionista. Coleccionista desde $12.000 en compras de los
  últimos 12 meses (`UMBRAL_COLECCIONISTA_UYU`). Cuentan también las compras de
  antes del club (tabla `club_historial`, migración 0026): no dan amaditos,
  sólo pesan en el nivel y salen solas a los 12 meses. Los beneficios de cada
  nivel son de la fase 2.

### Por qué $12.000 para Coleccionista

Se miraron las ventas de WhatsApp de diciembre 2025 a noviembre 2026 (planilla
de Gaby). El ticket típico es de unos $2.000. Con $12.000 (unos 6 libros al año,
uno cada dos meses) quedan como Coleccionista unas 15 personas: los clientes que
compran todos los meses (los primeros superan los $70.000 al año) y algunos de
compras grandes. Es el 3–5 % de los clientes de WhatsApp. Es una hipótesis: se
revisa con los datos del club después de los primeros meses.

## Cómo se maneja solo

| Qué | Dónde |
| --- | --- |
| Base | D1 de pedidos: `club_miembros`, `club_llaves`, `club_movimientos`, `club_sesiones`, `club_enlaces`, `club_revision` (migración `0025_club_amado.sql`) |
| Compras web | Se acreditan al abrir Mi cuenta (al instante) y en la corrida nocturna |
| Compras por WhatsApp | Corrida nocturna `.github/workflows/club-amado-nocturno.yml` lee la planilla de Gaby |
| Mi cuenta | `/mi-cuenta` — entra con Google o con un enlace al correo |
| Clientes de WhatsApp | Gaby genera su enlace personal en `/panel/club`. Lo pueden pedir con el botón de `/mi-cuenta` |
| Sumar el correo | Dentro de `/mi-cuenta`, con un código que llega al correo. Une las compras de la web y de WhatsApp en una sola ficha |
| Usar en la web | Casilla «Usar mis amaditos» en el carrito |
| Usar por WhatsApp | `/panel/club` → Descontar, y «Mandarle el precio final por WhatsApp» deja el mensaje escrito |
| Filas dudosas de la planilla | `/panel/club` → Para revisar |

### La planilla

- Las filas con «(WEB)» no se acreditan: ya suman por la web.
- TOTAL acredita; SEÑA espera; SALDO acredita la seña + el saldo.
- Celular incompleto, monto ilegible, filas repetidas o saldos sin su seña van
  a revisión para Gaby.
- La clave de cada venta sale del contenido (fecha, celular, libro, monto), no
  del número de fila: insertar filas no duplica nada.

Para leerla, la cuenta de servicio
`ga4-reporter@amado-libros-analytics.iam.gserviceaccount.com` necesita permiso
de lector sobre la planilla, y el proyecto `amado-libros-analytics` tiene que
tener activada la API de Google Sheets (se enciende corriendo la nocturna a mano
con `habilitar_planilla = 1`). Si la planilla no se puede leer, la web, los
cumpleaños y las bienvenidas corren igual y la corrida queda en rojo.

Las listas de personas (campañas de regalo) van en el secreto `CLUB_REGALO_JSON`,
nunca en el repositorio.

## Imprevistos

| Qué pasa | Qué hace el club |
| --- | --- |
| Pedido web entregado | Lo usado sigue descontado |
| Pedido web devuelto | Se retira lo que sumó y vuelve lo que se usó, con su vencimiento |
| Venta por WhatsApp devuelta | `/panel/club` → Anular en el movimiento |
| Descuento cargado por error | `/panel/club` → Anular (y Restablecer si hacía falta) |
| Doble clic en Descontar | Cuenta una sola vez (clave del formulario) |
| Gaby corrige una fila de la planilla | La venta vieja se anula y suma la corregida |
| Gaby borra una fila | Va a revisión: Anular o Dejarla |
| Faltan muchas filas juntas | No se corrige nada (planilla mal leída) |

Anular no borra: deja una marca `anula:<movimiento>`. Las condiciones para el
cliente están en `/terminos/#club-amado`.

## Seguridad

- Un celular o un correo pertenece a una sola ficha. Ver el saldo exige haber
  demostrado que es tuyo: enlace que llegó a tu correo o a tu WhatsApp, o
  ingreso con Google. Escribir un celular ajeno en el carrito no da acceso.
- Enlaces de un solo uso, guardados como SHA-256. Mail: 30 minutos. WhatsApp: 7 días.
- Código para sumar el correo: 8 caracteres, un solo uso, 30 minutos, y sirve
  en la cuenta que lo pidió. Es un código y no un enlace para que funcione
  aunque el correo se abra en otra app y para que abrir un mail ajeno no una cuentas.
- Límites de mails (ingreso y código juntos): 3 por correo por hora, 10 por IP por hora y 80 por
  día en total (el plan gratuito del proveedor de correo manda 100 por día).

## Arranque

`CLUB_INICIO` en `functions/_shared/club-logic.js` marca desde cuándo suman las
compras. Se ajusta al día en que el club sale a producción.

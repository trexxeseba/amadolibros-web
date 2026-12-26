# Control de adjudicaciones estatales (`/panel/utu`)

Herramienta de Gaby, Lola y Seba para seguir una compra estatal hasta la entrega.
Arrancó con UTU 313 (compra directa 206/2026, OC-CD-2026-0313) y sirve para las que vengan.

- **Acceso**: la misma clave o Windows Hello del panel. Cada dispositivo elige una vez quién es
  (Gaby, Lola o Seba); los cambios y verificaciones llevan ese nombre.
- **Datos**: D1 de producción (`migrations/0029_utu_control.sql`). Un documento JSON por
  adjudicación con número de versión; si dos personas guardan a la vez, la segunda reaplica su
  cambio sobre la versión nueva, sin pisar nada.
- **Historial**: cada guardado deja el documento anterior en `utu_historial`. Es la copia de
  seguridad y el botón «Volver a antes».
- **Comprobantes**: fotos y PDF hasta 1,5 MB en `utu_adjuntos` (las fotos se achican en el navegador).
- **Exportar**: Excel (.xlsx), PDF (imprimir → Guardar como PDF) y copia JSON, que se puede restaurar.
- **Lógica**: `functions/_shared/utu-logica.js` (la misma corre en el servidor, los tests y el navegador).
  Datos iniciales: `functions/_shared/utu-semilla.js`, cargados solo la primera vez.

Nunca compra, cancela ni libera reservas: recomienda, y las personas lo hacen a mano en cada proveedor.

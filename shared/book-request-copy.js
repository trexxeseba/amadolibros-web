/** Textos de la búsqueda de libros que comparten la página y los correos. */
export const RESPONSE_TIME_TEXT =
  'Te pasamos precio y plazo en menos de 48 horas. Si es urgente, marcalo y lo vemos primero.';

/** En el correo de confirmación el pedido ya salió: la urgencia se avisa respondiendo. */
export const CONFIRMATION_TIME_TEXT =
  'Te pasamos precio y plazo en menos de 48 horas. Si es urgente, respondé este correo y lo vemos primero.';

const SITE = 'https://www.amadolibros.com';

/** Lo que el cliente puede hacer con Amado Libros, para el correo de confirmación. */
export const SERVICES = Object.freeze([
  { title: 'Catálogo en línea', text: 'Miles de títulos para comprar desde tu casa.', url: `${SITE}/catalogo` },
  { title: 'Libros por encargo', text: 'Buscamos el título que necesitás y te confirmamos precio y plazo antes de reservar.', url: `${SITE}/libros-por-encargo` },
  { title: 'Agotados e importados', text: 'Rastreamos ediciones difíciles de conseguir en Uruguay.', url: `${SITE}/libros-agotados-importados-uruguay` },
  { title: 'Encargos del exterior', text: 'Revistas, discos, antigüedades y otros objetos: te los cotizamos.', url: `${SITE}/encargos-del-exterior/` },
  { title: 'Regalos', text: 'Ideas para regalar libros, listas para elegir.', url: `${SITE}/regalos` },
  { title: 'Envíos a todo el país', text: 'Entrega en Montevideo y en el interior, o retiro a pasos de Plaza Matriz.', url: `${SITE}/envios` },
]);

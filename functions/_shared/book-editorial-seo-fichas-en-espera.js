// Fichas editoriales escritas pero todavía sin publicar.
//
// El 9/12/2026 se revisaron los lotes 4, 6, 7, 8 y 9 abriendo la fuente de cada
// ficha. En 24 la web de la editorial (Desclée De Brouwer y Tyndale) frena las
// visitas automáticas y no se pudo comprobar el ISBN ni las páginas.
//
// El 10/12/2026 se cruzaron con la ficha de Agapea (agapea.com), que muestra
// ISBN, título, autores, editorial, fecha y páginas. 18 coincidieron en todo lo
// que afirma la ficha y salieron de esta lista. Quedan 6:
//   - Tyndale: Agapea no informa páginas (la ficha dice 1.704) y la web de
//     Tyndale no se pudo leer.
//   - 5 de Desclée cuya edición o año no coincide con Agapea (detalle en cada
//     línea). Hay que corregir el dato o confirmarlo con el libro en la mano.
// El registro las saltea. Para publicar una, se borra su línea de esta lista.

export const SEO_FICHAS_EN_ESPERA = Object.freeze(new Set([
  '9781496438317', // lote 4, Tyndale Español: páginas sin segunda fuente
  '9788433024831', // lote 6, Desclée: ficha 3ª ed. 2022, Agapea 1ª ed. 2011
  '9788433026958', // lote 8, Desclée: ficha 2.ª ed., Agapea 1ª ed. 2014
  '9788433027375', // lote 8, Desclée: ficha 2.ª ed., Agapea 1ª ed. 2014
  '9788433015600', // lote 8, Desclée: ficha 2.ª ed., Agapea 1ª ed. 13ª imp. 2005
  '9788433020185', // lote 9, Desclée: ficha 2.ª ed. 2006, Agapea 1ª ed. 4ª imp. 2008
]));

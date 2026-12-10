// Fichas editoriales escritas pero todavía sin publicar.
//
// El 9/12/2026 se revisaron los lotes 4, 6, 7, 8 y 9 abriendo la fuente de cada
// ficha. En estas 24 la web de la editorial (Desclée De Brouwer y Tyndale)
// frena las visitas automáticas y no se pudo comprobar el ISBN ni las páginas.
// El registro las saltea hasta que alguien las cruce con otra fuente que
// muestre el mismo ISBN. Para publicar una, se borra su línea de esta lista.

export const SEO_FICHAS_EN_ESPERA = Object.freeze(new Set([
  '9781496438317', // lote 4, Tyndale Español
  '9788433032829', // lote 6, Desclée De Brouwer
  '9788433024831', // lote 6, Desclée De Brouwer
  '9788433032256', // lote 6, Desclée De Brouwer
  '9788433032423', // lote 6, Desclée De Brouwer
  '9788433030894', // lote 8, Desclée De Brouwer
  '9788433031648', // lote 8, Desclée De Brouwer
  '9788433031969', // lote 8, Desclée De Brouwer
  '9788433032041', // lote 8, Desclée De Brouwer
  '9788433032720', // lote 8, Desclée De Brouwer
  '9788433039682', // lote 8, Desclée De Brouwer
  '9788433031501', // lote 8, Desclée De Brouwer
  '9788433028068', // lote 8, Desclée De Brouwer
  '9788433025371', // lote 8, Desclée De Brouwer
  '9788433026521', // lote 8, Desclée De Brouwer
  '9788433026798', // lote 8, Desclée De Brouwer
  '9788433026958', // lote 8, Desclée De Brouwer
  '9788433027375', // lote 8, Desclée De Brouwer
  '9788433029508', // lote 8, Desclée De Brouwer
  '9788433015600', // lote 8, Desclée De Brouwer
  '9788433023551', // lote 9, Desclée De Brouwer
  '9788433020185', // lote 9, Desclée De Brouwer
  '9788433026088', // lote 9, Desclée De Brouwer
  '9788433030498', // lote 9, Desclée De Brouwer
]));

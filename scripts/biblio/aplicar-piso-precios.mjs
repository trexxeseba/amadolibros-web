// Suba de precios en Biblio sin tocar nada más que el precio.
//
// Toma el archivo que arma el exportador (biblio-amado-full.txt) y lo reduce a los libros que Biblio ya
// tiene publicados, con este precio por libro:
//
//   precio_nuevo = max(precio_del_exportador, precio_publicado_hoy x multiplicador)
//
// "Precio publicado hoy" sale de un archivo base (una línea "sku:precio" por libro, leído de Biblio el
// 2/12/2026). Así ningún libro queda con menos de +15% aunque su precio en Mercado Libre haya bajado
// desde la última carga, y los que ya subían más (porque en el catálogo subieron) siguen al catálogo.
// No agrega libros nuevos a Biblio: solo actualiza los que ya están.
//
// Uso: node scripts/biblio/aplicar-piso-precios.mjs --entrada out/biblio/biblio-amado-full.txt
//        --base scripts/biblio/precios-biblio-2026-12-02.txt --multiplicador 1.15
//        --salida out/biblio/biblio-amado-precios.txt --cambios out/biblio/biblio-precios-cambios.csv
import fs from 'node:fs/promises';

function arg(nombre, porDefecto) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

const entrada = arg('entrada', 'out/biblio/biblio-amado-full.txt');
const base = arg('base', 'scripts/biblio/precios-biblio-2026-12-02.txt');
const multiplicador = Number(arg('multiplicador', '1.15'));
const salida = arg('salida', 'out/biblio/biblio-amado-precios.txt');
const cambios = arg('cambios', 'out/biblio/biblio-precios-cambios.csv');

if (!Number.isFinite(multiplicador) || multiplicador < 1 || multiplicador > 3) {
  throw new Error(`Multiplicador inválido: ${multiplicador}`);
}

// Los precios se manejan en centavos enteros para no arrastrar errores de decimales.
const centavos = (texto) => Math.round(Number(texto) * 100);
const dolares = (c) => (c / 100).toFixed(2);

const precioHoy = new Map();
for (const par of (await fs.readFile(base, 'utf8')).split(/\s+/).filter(Boolean)) {
  const [sku, precio] = par.split(':');
  if (!/^\d+$/.test(sku) || !Number.isFinite(Number(precio)) || Number(precio) <= 0) {
    throw new Error(`Línea inválida en el archivo base: ${par}`);
  }
  precioHoy.set(`MLU${sku}`, centavos(precio));
}

const lineas = (await fs.readFile(entrada, 'utf8')).split('\n');
while (lineas.length && lineas[lineas.length - 1] === '') lineas.pop();
const encabezado = lineas[0].split('\t');
const iId = encabezado.indexOf('Book ID');
const iPrecio = encabezado.indexOf('Price');
const iTitulo = encabezado.indexOf('Title');
if (iId < 0 || iPrecio < 0 || iTitulo < 0) throw new Error('El archivo de entrada no tiene Book ID, Price y Title');

const filas = [lineas[0]];
const detalle = ['sku,titulo,precio_hoy_usd,precio_nuevo_usd,variacion_pct,motivo'];
const resumen = { en_biblio_y_en_carga: 0, exacto_piso: 0, sube_mas_que_piso: 0, solo_en_carga_no_se_sube: 0, base_total: 0, nuevo_total: 0 };

for (const linea of lineas.slice(1)) {
  const c = linea.split('\t');
  if (c.length !== encabezado.length) throw new Error(`Fila con ${c.length} columnas en vez de ${encabezado.length}: ${c[iId]}`);
  const hoy = precioHoy.get(c[iId]);
  if (hoy === undefined) { resumen.solo_en_carga_no_se_sube += 1; continue; }
  const piso = Math.ceil(hoy * multiplicador - 1e-9);
  const delExportador = centavos(c[iPrecio]);
  const nuevo = Math.max(piso, delExportador);
  const motivo = nuevo === piso && delExportador < piso ? 'piso +15% (el catalogo daba menos)' : (nuevo === piso ? 'igual al piso +15%' : 'sigue al catalogo (sube mas de 15%)');
  c[iPrecio] = dolares(nuevo);
  filas.push(c.join('\t'));
  resumen.en_biblio_y_en_carga += 1;
  resumen.base_total += hoy;
  resumen.nuevo_total += nuevo;
  if (nuevo > piso) resumen.sube_mas_que_piso += 1; else resumen.exacto_piso += 1;
  const titulo = c[iTitulo].replaceAll('"', '""');
  detalle.push(`${c[iId]},"${titulo}",${dolares(hoy)},${dolares(nuevo)},${(((nuevo - hoy) / hoy) * 100).toFixed(1)},${motivo}`);
}

const sinFila = [...precioHoy.keys()].length - resumen.en_biblio_y_en_carga;
await fs.writeFile(salida, `${filas.join('\n')}\n`, 'utf8');
await fs.writeFile(cambios, `${detalle.join('\n')}\n`, 'utf8');

const salidaResumen = {
  multiplicador,
  libros_que_se_actualizan: resumen.en_biblio_y_en_carga,
  quedan_en_el_piso_15: resumen.exacto_piso,
  suben_mas_de_15_por_el_catalogo: resumen.sube_mas_que_piso,
  libros_nuevos_de_la_carga_que_no_se_agregan: resumen.solo_en_carga_no_se_sube,
  libros_de_biblio_que_no_estan_en_la_carga_no_se_tocan: sinFila,
  lista_actual_total_usd: Number(dolares(resumen.base_total)),
  lista_nueva_total_usd: Number(dolares(resumen.nuevo_total)),
  variacion_total_pct: Number((((resumen.nuevo_total - resumen.base_total) / resumen.base_total) * 100).toFixed(2)),
};
console.log(JSON.stringify(salidaResumen, null, 2));

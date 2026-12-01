// Limpieza de canales: saca de Biblio lo que ya no está disponible en Mercado Libre.
//
// Qué hace (solo lee y calcula; no sube nada):
//  1. Lee el catálogo público (lo que hoy hay con stock en Mercado Libre).
//  2. Lee el archivo que el exportador de Biblio arma con ese catálogo (lo que Biblio debería tener hoy).
//  3. Compara con el estado anterior (lo que se le mandó a Biblio la vez pasada).
//  4. Arma el archivo de bajas para Biblio (precio 0 = Biblio lo saca de la venta) y el resumen.
//
// Uso: node scripts/limpieza-canales/calcular-bajas.mjs --catalogo <json|url> --exportacion <txt>
//        --estado <json> --skip <txt> --salida <carpeta> [--forzar]
import fs from 'node:fs/promises';
import path from 'node:path';

export const MIN_ITEMS_CATALOGO = 3000;
export const MAX_BAJAS_PORCENTAJE = 0.2;
export const MAX_BAJAS_MINIMO = 50;

const HEADERS = ['Book ID', 'Status (A=add)', 'Price', 'Currency', 'Author', 'Title', 'Description', 'Book Condition', 'Publisher', 'Publication Date', 'ISBN', 'Binding', 'Quantity', 'Language', 'Image URL', 'Catalog', 'Keywords', 'Image URL 2', 'Image URL 3', 'Image URL 4', 'Image URL 5', 'Pages', 'First Edition'];

// SKUs con stock hoy en Mercado Libre.
export function skusDisponibles(catalogo) {
  const items = Array.isArray(catalogo) ? catalogo : (catalogo?.items ?? catalogo?.products ?? Object.values(catalogo ?? {}).find(Array.isArray) ?? []);
  const vivos = new Set();
  for (const item of items) {
    const activo = String(item?.status ?? '').toLowerCase() === 'active';
    if (item?.id && activo && Number(item?.available_quantity) > 0) vivos.add(String(item.id));
  }
  return { total: items.length, vivos };
}

// Columna "Book ID" de un archivo TSV de Biblio.
export function skusDeExportacion(tsv) {
  const lineas = String(tsv).split('\n').filter((l) => l.trim() !== '');
  if (!lineas.length) return new Set();
  const cabecera = lineas[0].split('\t');
  const col = cabecera.indexOf('Book ID');
  if (col < 0) throw new Error('El archivo de exportación no tiene la columna Book ID');
  return new Set(lineas.slice(1).map((l) => l.split('\t')[col]?.trim()).filter(Boolean));
}

export function skusDeSkip(texto) {
  return new Set(String(texto).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));
}

// Decide qué se saca. Pura: sin red ni archivos.
export function calcularBajas({ vivos, totalCatalogo, deberiaTener, estadoPrevio, skip, forzar = false }) {
  if (totalCatalogo < MIN_ITEMS_CATALOGO) {
    throw new Error(`Catálogo sospechosamente chico (${totalCatalogo} fichas, mínimo ${MIN_ITEMS_CATALOGO}). No se saca nada.`);
  }
  const primeraVez = !estadoPrevio;
  const previos = new Set(estadoPrevio?.skus ?? []);
  // Regla: se saca de Biblio solo lo que ya no tiene stock en Mercado Libre.
  // Lo que sigue con stock no se toca aunque el exportador hoy no lo mande (cargados a mano, duplicados, etc.).
  const bajas = new Set();
  for (const sku of [...previos, ...skip]) if (!vivos.has(sku) && !deberiaTener.has(sku)) bajas.add(sku);

  const tope = Math.max(MAX_BAJAS_MINIMO, Math.ceil(previos.size * MAX_BAJAS_PORCENTAJE));
  const frenado = !forzar && bajas.size > tope;
  return {
    primeraVez,
    bajas: [...bajas].sort(),
    frenado,
    tope,
    // Se sigue vigilando lo que se mandó y todavía tiene stock, para sacarlo cuando se agote.
    estadoNuevo: { skus: [...new Set([...deberiaTener, ...[...previos].filter((s) => vivos.has(s))])].sort(), actualizado: new Date().toISOString() },
  };
}

// Archivo de bajas para Biblio: mismas columnas que la carga, con precio 0 (Biblio lo saca de la venta).
export function archivoBajas(skus) {
  const filas = skus.map((sku) => {
    const fila = Object.fromEntries(HEADERS.map((h) => [h, '']));
    Object.assign(fila, { 'Book ID': sku, 'Status (A=add)': 'A', Price: '0', Currency: 'USD', Author: 'Unknown', Title: 'Sold', Description: 'Sold', 'Book Condition': 'Used', Quantity: '0' });
    return HEADERS.map((h) => fila[h]).join('\t');
  });
  return [HEADERS.join('\t'), ...filas].join('\n') + '\n';
}

async function leer(origen) {
  if (/^https?:\/\//.test(origen)) {
    const r = await fetch(origen, { headers: { 'Accept-Encoding': 'identity' } });
    if (!r.ok) throw new Error(`HTTP ${r.status} al leer ${origen}`);
    return r.text();
  }
  return fs.readFile(origen, 'utf8');
}

async function leerOpcional(archivo) {
  try { return await fs.readFile(archivo, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

function arg(nombre, def) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? process.argv[i + 1] : def;
}

async function main() {
  const catalogo = JSON.parse(await leer(arg('catalogo', 'https://pub-b2b408811ae24e3da04cda79c6ff084d.r2.dev/catalog.json')));
  const exportacion = await leer(arg('exportacion', 'out/biblio/biblio-amado-full.txt'));
  const estadoTxt = await leerOpcional(arg('estado', 'estado/biblio.json'));
  // Primera vez: si se dejó la descarga de inventario de Biblio (estado/inventario-inicial.tsv), se usa como "lo que hay hoy en Biblio".
  const inicialTxt = estadoTxt ? null : await leerOpcional(arg('inventario-inicial', 'estado/inventario-inicial.tsv'));
  const estadoPrevio = estadoTxt ? JSON.parse(estadoTxt) : inicialTxt ? { skus: [...skusDeExportacion(inicialTxt)] } : null;
  const skip = skusDeSkip((await leerOpcional(arg('skip', 'scripts/biblio/skip-skus.txt'))) ?? '');
  const salida = arg('salida', 'out/limpieza');
  const forzar = process.argv.includes('--forzar');

  const { total, vivos } = skusDisponibles(catalogo);
  const deberiaTener = skusDeExportacion(exportacion);
  const r = calcularBajas({ vivos, totalCatalogo: total, deberiaTener, estadoPrevio, skip, forzar });

  await fs.mkdir(salida, { recursive: true });
  await fs.writeFile(path.join(salida, 'biblio-bajas.txt'), archivoBajas(r.bajas), 'utf8');
  await fs.writeFile(path.join(salida, 'biblio-estado-nuevo.json'), JSON.stringify(r.estadoNuevo), 'utf8');
  const resumen = { fichas_en_catalogo: total, con_stock: vivos.size, biblio_deberia_tener: deberiaTener.size, bajas: r.bajas.length, primera_vez_sin_historial: r.primeraVez, frenado_por_seguridad: r.frenado, tope_de_bajas: r.tope };
  await fs.writeFile(path.join(salida, 'resumen.json'), JSON.stringify(resumen, null, 2), 'utf8');
  console.log(JSON.stringify(resumen, null, 2));
  if (r.frenado) { console.error(`Se frenó: ${r.bajas.length} bajas superan el tope de ${r.tope}. Revisar y correr con --forzar si es correcto.`); process.exit(3); }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });

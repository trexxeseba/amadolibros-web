// Limpieza de canales, parte Todocolección: arma el fichero de bajas de Importamatic con los lotes
// que se publicaron en Todocolección y ya no tienen stock en Mercado Libre.
//
// - La referencia de cada lote en Todocolección es el código de la publicación de Mercado Libre (MLU...).
// - Los lotes cargados a mano no tienen referencia: no se tocan.
// - Formato (guía de Importamatic, "Dar de baja referencias"): basta con REFERENCIA y OPERACIÓN, separados por #.
// - El nombre del fichero NO lleva "full": eso haría que Todocolección borrara todo lo que no venga en el fichero.
//
// Uso: node scripts/limpieza-canales/calcular-bajas-tc.mjs --catalogo <json|url> --estado <json>
//        --inventario-inicial <txt> --salida <carpeta> [--forzar]
import fs from 'node:fs/promises';
import path from 'node:path';
import { skusDisponibles, calcularBajas } from './calcular-bajas.mjs';

export function archivoBajasTC(refs) {
  return ['REFERENCIA#OPERACIÓN', ...refs.map((r) => `${r}#BAJA`)].join('\n') + '\n';
}

// Lista de referencias: una por línea o separadas por espacios; acepta "MLU123" o "123".
export function refsDeTexto(texto) {
  return String(texto).split(/\s+/).map((s) => s.trim()).filter((s) => /^(MLU)?\d{6,}$/.test(s)).map((s) => (s.startsWith('MLU') ? s : `MLU${s}`));
}

function arg(nombre, def) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? process.argv[i + 1] : def;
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

async function main() {
  const catalogo = JSON.parse(await leer(arg('catalogo', 'https://pub-b2b408811ae24e3da04cda79c6ff084d.r2.dev/catalog.json')));
  const estadoTxt = await leerOpcional(arg('estado', 'estado/tc.json'));
  const inicialTxt = estadoTxt ? null : await leerOpcional(arg('inventario-inicial', 'estado/tc-inventario-inicial.txt'));
  const estadoPrevio = estadoTxt ? JSON.parse(estadoTxt) : inicialTxt ? { skus: refsDeTexto(inicialTxt) } : null;
  const salida = arg('salida', 'out/limpieza');
  const forzar = process.argv.includes('--forzar');

  const { total, vivos } = skusDisponibles(catalogo);
  // A Todocolección no se le dan altas desde acá: lo que "debería tener" es lo que ya tiene y sigue con stock.
  const r = calcularBajas({ vivos, totalCatalogo: total, deberiaTener: new Set(), estadoPrevio, skip: new Set(), forzar });

  await fs.mkdir(salida, { recursive: true });
  await fs.writeFile(path.join(salida, 'tc-bajas.csv'), archivoBajasTC(r.bajas), 'utf8');
  await fs.writeFile(path.join(salida, 'tc-estado-nuevo.json'), JSON.stringify(r.estadoNuevo), 'utf8');
  const resumen = { lotes_con_referencia: (estadoPrevio?.skus ?? []).length, bajas: r.bajas.length, sigue_vigilando: r.estadoNuevo.skus.length, primera_vez_sin_historial: r.primeraVez, frenado_por_seguridad: r.frenado, tope_de_bajas: r.tope };
  await fs.writeFile(path.join(salida, 'resumen-tc.json'), JSON.stringify(resumen, null, 2), 'utf8');
  console.log(JSON.stringify(resumen, null, 2));
  if (r.frenado) { console.error(`Se frenó: ${r.bajas.length} bajas superan el tope de ${r.tope}.`); process.exit(3); }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });

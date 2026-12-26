// Control diario de stock de Agrícola Jerez (Seba, 23/12/2026: "Armar control diario").
//
//   node hermes-monitor/jerez-stock.mjs <publicadas-vintage.json> [--real]
//
// Lee en la web de Jerez la ficha de cada libro publicado en Amado Vintage con fuente "jerez". Si dejó de estar "Disponible"
// (agotado, bajo petición o ficha dada de baja) lo vuelve a leer y, si se confirma, PAUSA esa publicación. La web la saca sola en su
// próxima actualización (scripts/vintage-cloud/web.mjs). Nunca publica, reactiva ni cambia precios: si un libro vuelve o Jerez cambia
// su precio, avisa por mail. Si la web de Jerez no se puede leer bien, no toca nada y avisa.
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
import {sendMail} from '../scripts/vintage-cloud/aviso.mjs';
import {exigirVintage, exigirItemDeVintage} from './guardia.mjs';
import {CUENTA_HERMES} from './lib.mjs';

const execFileP = promisify(execFile);
const pausa = ms => new Promise(r => setTimeout(r, ms));
export const PAUSA_MS = 10000; // el robots.txt de Jerez pide 10 segundos entre pedidos
export const MAX_ILEGIBLES = 0.2, MAX_AGOTADOS = 0.4; // por encima, lo raro es la lectura y no el stock: no se pausa nada
export const TABLA = 'jerez_stock';
export const ESQUEMA = `CREATE TABLE IF NOT EXISTS ${TABLA} (item_id TEXT PRIMARY KEY,ean TEXT NOT NULL,titulo TEXT NOT NULL,estado TEXT NOT NULL,pvp REAL,pausada_at INTEGER,visto_at INTEGER NOT NULL)`;

export const fichaUrl = l => `https://www.agricolajerez.com/product/${l.url_portada.at(-1).split('/').at(-2)}`;
export const librosPublicados = (publicadas, libros) => {
  const porEan = new Map(libros.map(l => [l.ean, l]));
  return Object.values(publicadas ?? {}).filter(p => p?.item_id && p.fuente === 'jerez' && porEan.has(p.ean)).map(p => ({item_id: p.item_id, ean: p.ean, titulo: porEan.get(p.ean).titulo, url: fichaUrl(porEan.get(p.ean))}));
};
// Estado de una ficha. Solo cuenta lo que dice la propia ficha del libro (mismo ISBN); cualquier otra cosa es "ilegible".
export function leerEstado({status, html}, ean) {
  if (status === 404 || status === 410) return {estado: 'sin_ficha', pvp: null};
  const texto = String(html ?? '');
  const dice = texto.match(/Disponibilidad:<\/span>\s*<strong[^>]*>\s*([^<]+?)\s*</i)?.[1];
  if (status !== 200 || !dice || !texto.replace(/[-\s]/g, '').includes(ean)) return {estado: 'ilegible', pvp: null};
  const precio = texto.match(/class="price-new">\s*([\d.]+(?:,\d+)?)\s*€/)?.[1];
  const estado = /^disponible$/i.test(dice) ? 'disponible' : /^agotado$/i.test(dice) ? 'agotado' : /^bajo petici[oó]n$/i.test(dice) ? 'bajo_peticion' : 'ilegible';
  return {estado, pvp: precio ? Number(precio.replace(/\./g, '').replace(',', '.')) : null};
}
async function bajar(url) {
  try {
    const {stdout} = await execFileP('curl', ['-sS', '-L', '--max-redirs', '3', '--proto', '=https', '-m', '25', '-w', '\n%{http_code}', url], {maxBuffer: 5e6});
    const i = stdout.lastIndexOf('\n');
    return {status: Number(stdout.slice(i + 1)), html: stdout.slice(0, i)};
  } catch { return {status: 0, html: ''}; }
}
const faltante = e => ['agotado', 'bajo_peticion', 'sin_ficha'].includes(e);
const DICE = {agotado: 'agotado', bajo_peticion: 'bajo petición', sin_ficha: 'ya no tiene ficha'};

async function pausar(ml, id, real) {
  let item;
  try { item = await ml.get(`/items/${id}`); } catch { return 'no_se_pudo_leer'; }
  exigirItemDeVintage(item);
  if (item.status !== 'active') return `ya_estaba_${item.status}`;
  if (!real) return 'se_pausaria';
  try { await ml.put(`/items/${id}`, {status: 'paused'}); } catch (e) { return `fallo_${e.code}`; }
  const despues = await ml.get(`/items/${id}`).catch(() => null);
  return despues?.status === 'paused' ? 'pausada' : 'sin_confirmar';
}

export async function correr({libros, ml, query, real = false, leer = bajar, esperar = pausa, enviar = sendMail, ahora = Date.now(), log = console.log}) {
  if (!libros.length) return {motivo: 'sin_libros'};
  if (real) await query(ESQUEMA);
  const existe = (await query("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [TABLA])).length > 0;
  const previos = new Map((existe ? await query(`SELECT * FROM ${TABLA}`) : []).map(r => [r.item_id, r]));
  let primero = true;
  const mirar = async l => { if (!primero) await esperar(PAUSA_MS); primero = false; return leerEstado(await leer(l.url), l.ean); };
  const filas = [];
  let bloqueos = 0;
  for (const l of libros) {
    const r = await mirar(l);
    filas.push({...l, ...r});
    bloqueos = r.estado === 'ilegible' ? bloqueos + 1 : 0;
    if (bloqueos >= 5) break; // cinco seguidas sin poder leer: no se insiste
  }
  // Segunda lectura de lo que falta y de lo que no se leyó, antes de decidir.
  if (bloqueos < 5) for (const f of filas.filter(x => x.estado !== 'disponible')) {
    const otra = await mirar(f);
    if (faltante(f.estado) && otra.estado !== f.estado) Object.assign(f, faltante(otra.estado) ? otra : {estado: otra.estado === 'disponible' ? 'disponible' : 'ilegible', pvp: otra.pvp});
    else if (f.estado === 'ilegible') Object.assign(f, faltante(otra.estado) ? {estado: 'ilegible'} : otra); // una sola lectura de "falta" no alcanza
  }
  const ilegibles = libros.length - filas.filter(f => f.estado !== 'ilegible').length, faltan = filas.filter(f => faltante(f.estado));
  // Lo ya pausado por este control no cuenta como novedad.
  const nuevos = faltan.filter(f => !previos.get(f.item_id)?.pausada_at);
  const raro = ilegibles > libros.length * MAX_ILEGIBLES ? 'no_se_pudo_leer' : nuevos.length > Math.max(3, libros.length * MAX_AGOTADOS) ? 'demasiados_agotados' : null;
  const avisos = [], res = {modo: real ? 'real' : 'simulacro', libros: libros.length, disponibles: filas.filter(f => f.estado === 'disponible').length, faltan: faltan.length, ilegibles, raro, pausas: {}, vuelven: 0, precio_cambio: 0};
  if (raro) avisos.push(raro === 'no_se_pudo_leer' ? `Hoy no se pudo leer bien la web de Jerez: ${ilegibles} de ${libros.length} libros quedaron sin control. No se pausó nada.` : `Hoy la web de Jerez muestra ${nuevos.length} de ${libros.length} libros sin stock de golpe. Parece un problema de su web, así que no se pausó nada. Conviene mirarlo.`);
  else {
    if (real) await exigirVintage(ml);
    for (const f of nuevos) {
      f.resultado = await pausar(ml, f.item_id, real);
      res.pausas[f.resultado] = (res.pausas[f.resultado] ?? 0) + 1;
      log(`${f.item_id}\t${f.estado}\t${f.resultado}\t${f.titulo.slice(0, 50)}`);
      if (f.resultado === 'pausada') avisos.push(`Pausado (${DICE[f.estado]} en Jerez): ${f.titulo}, ${f.item_id}.`);
      else if (!f.resultado.startsWith('ya_estaba') && real) avisos.push(`NO se pudo pausar (${DICE[f.estado]} en Jerez): ${f.titulo}, ${f.item_id}. Mañana se intenta de nuevo; mientras tanto sigue a la venta.`);
    }
    for (const f of filas) {
      const p = previos.get(f.item_id);
      if (f.estado === 'disponible' && p?.pausada_at) { res.vuelven++; f.volvio = true; avisos.push(`Jerez lo tiene de nuevo: ${f.titulo}, ${f.item_id}. Sigue pausado hasta que lo decidas.`); }
      if (f.estado === 'disponible' && p?.pvp && f.pvp && Math.abs(f.pvp - p.pvp) >= 0.01) { res.precio_cambio++; avisos.push(`Jerez cambió el precio de ${f.titulo}, ${f.item_id}: de ${p.pvp} a ${f.pvp} euros. Nuestro precio no se tocó.`); }
    }
    // Se guarda después de actuar. Lo ilegible conserva lo que se sabía.
    if (real) for (const f of filas.filter(x => x.estado !== 'ilegible')) {
      const p = previos.get(f.item_id);
      const pausada = f.volvio ? null : f.resultado === 'pausada' ? ahora : p?.pausada_at ?? null;
      await query(`INSERT INTO ${TABLA}(item_id,ean,titulo,estado,pvp,pausada_at,visto_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(item_id) DO UPDATE SET estado=excluded.estado,pvp=COALESCE(excluded.pvp,pvp),pausada_at=excluded.pausada_at,visto_at=excluded.visto_at`, [f.item_id, f.ean, f.titulo, f.estado, f.pvp, pausada, ahora]);
    }
  }
  if (avisos.length && real) res.mail = await enviar({asunto: raro ? 'no se pudo controlar el stock de hoy' : 'novedades de stock', texto: avisos.join('\n'), prefijo: 'Stock de Jerez'});
  log(JSON.stringify({jerez_stock: res}));
  return {res, filas, avisos};
}

async function main() {
  const [, , pubPath, ...flags] = process.argv;
  const publicadas = JSON.parse(await fs.readFile(pubPath, 'utf8'));
  const {libros} = JSON.parse(await fs.readFile(new URL('./data/jerez-2026-12-23.json', import.meta.url), 'utf8'));
  const lista = librosPublicados(publicadas, libros);
  if (!lista.length) { console.log('No hay libros de Jerez publicados en los datos guardados.'); process.exit(1); }
  const r = await correr({libros: lista, query: d1Client(), ml: crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 1}), real: flags.includes('--real')});
  if (r.res.raro || r.avisos.some(a => a.startsWith('NO se pudo pausar')) || r.res.mail === 'error') process.exitCode = 1;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch(e => { console.error('fallo', e.code ?? e.message); process.exit(1); });

// Stock de lo publicado desde las librerías de España (Seba, 23/12/2026: "que nos permita subir y bajar stock según ellos lo hacen").
//
//   node scripts/librerias/stock.mjs <publicadas-vintage.json> [--real]
//
// No entra a las webs de las librerías: usa lo que ya leyó leer.mjs, que mira primero lo publicado.
//   - Si la librería dejó de tenerlo en dos lecturas distintas, PAUSA la publicación de Amado Vintage.
//   - Si volvió a tenerlo en dos lecturas, reactiva SOLO lo que pausó este mismo control. Lo pausado por otra razón (el vigía de
//     propiedad intelectual, una persona, Mercado Libre) no se toca, y con el freno del vigía puesto no se reactiva nada.
//   - Nunca cambia precios: si el libro encareció y ya no deja la ganancia, lo pausa no; avisa.
//   - Si de golpe falta casi todo, lo raro es la lectura: no toca nada y avisa.
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {brakeOn, blockedIsbns} from '../vintage-cloud/vigia-pi.mjs';
import {d1Client} from '../vintage-cloud/d1.mjs';
import {sendMail} from '../vintage-cloud/aviso.mjs';
import {exigirVintage, exigirItemDeVintage} from '../../hermes-monitor/guardia.mjs';
import {FUENTES} from './fuentes.mjs';
import {TABLA, TABLA_PUBLICADAS, preparar} from './catalogo.mjs';
import {precioLibreria, pesoDe} from './precio.mjs';

export const LECTURAS = 2, MAX_FALTAN = 0.4, MIN_RARO = 8, MAX_CAMBIOS = 200;
const HORA = 3600000;

export async function registrar(query, publicadas, ahora = Date.now()) {
  const filas = Object.values(publicadas ?? {}).filter(p => p?.item_id && p.fuente === 'librerias' && p.ean && p.compra);
  for (let i = 0; i < filas.length; i += 18) {
    const g = filas.slice(i, i + 18);
    await query(`INSERT INTO ${TABLA_PUBLICADAS}(item_id,isbn,fuente,precio,alta_at) VALUES ${g.map(() => '(?,?,?,?,?)').join(',')} ON CONFLICT(item_id) DO NOTHING`, g.flatMap(p => [p.item_id, p.ean, p.compra, p.precio ?? null, Number(p.ts) || ahora]));
  }
  return filas.length;
}

async function cambiar(ml, id, de, a, real) {
  let item;
  try { item = await ml.get(`/items/${id}`); } catch { return 'no_se_pudo_leer'; }
  exigirItemDeVintage(item);
  if (item.status !== de) return `estaba_${item.status}`;
  if (!real) return a === 'paused' ? 'se_pausaria' : 'se_reactivaria';
  try { await ml.put(`/items/${id}`, {status: a}); } catch (e) { return `fallo_${e.code}`; }
  const despues = await ml.get(`/items/${id}`).catch(() => null);
  return despues?.status === a ? (a === 'paused' ? 'pausada' : 'reactivada') : 'sin_confirmar';
}

export async function correr({publicadas, ml, query, real = false, fuentes = FUENTES, enviar = sendMail, freno = brakeOn, vetados = blockedIsbns, ahora = Date.now(), log = console.log}) {
  await preparar(query);
  const registradas = await registrar(query, publicadas, ahora);
  const filas = await query(`SELECT p.item_id,p.isbn,p.fuente,p.precio,p.pausada_at,p.aviso_precio,l.titulo,l.disponible,l.racha,l.pvp,l.peso_g,l.paginas,l.enc,(SELECT MAX(o.peso_g) FROM ${TABLA} o WHERE o.isbn=p.isbn) peso_otra,l.leido_at FROM ${TABLA_PUBLICADAS} p LEFT JOIN ${TABLA} l ON l.isbn=p.isbn AND l.fuente=p.fuente AND l.estado<>'pendiente' ORDER BY p.item_id`);
  // Un libro puede tener dos fichas en la misma librería: alcanza con que una lo tenga.
  const porItem = new Map();
  for (const f of filas) { const p = porItem.get(f.item_id); if (!p || (f.disponible && !p.disponible)) porItem.set(f.item_id, f); }
  const items = [...porItem.values()], res = {modo: real ? 'real' : 'simulacro', registradas, publicadas: items.length, resultado: {}, sin_lectura_reciente: 0, raro: []}, avisos = [];
  const frescas = items.filter(f => f.leido_at && ahora - f.leido_at < 72 * HORA && f.racha >= LECTURAS);
  res.sin_lectura_reciente = items.filter(f => !f.leido_at || ahora - f.leido_at >= 72 * HORA).length;
  const bajan = frescas.filter(f => !f.disponible && !f.pausada_at), suben = frescas.filter(f => f.disponible && f.pausada_at);
  const raras = new Set();
  for (const id of new Set(bajan.map(f => f.fuente))) {
    const total = items.filter(f => f.fuente === id && !f.pausada_at).length, n = bajan.filter(f => f.fuente === id).length;
    if (n >= MIN_RARO && n > total * MAX_FALTAN) { raras.add(id); avisos.push(`${fuentes[id]?.nombre ?? id}: de golpe figuran sin stock ${n} de ${total} libros. Parece un problema de su web, así que no se pausó nada. Conviene mirarlo.`); }
  }
  res.raro = [...raras];
  if (bajan.length + suben.length) await exigirVintage(ml);
  let cambios = 0;
  const hacer = async (f, de, a) => {
    if (cambios >= MAX_CAMBIOS) return;
    cambios++;
    const r = await cambiar(ml, f.item_id, de, a, real);
    res.resultado[r] = (res.resultado[r] ?? 0) + 1;
    log(`${f.item_id}\t${f.fuente}\t${r}\t${String(f.titulo ?? '').slice(0, 50)}`);
    if (r === 'pausada') await query(`UPDATE ${TABLA_PUBLICADAS} SET pausada_at=? WHERE item_id=?`, [ahora, f.item_id]);
    if (r === 'reactivada') await query(`UPDATE ${TABLA_PUBLICADAS} SET pausada_at=NULL WHERE item_id=?`, [f.item_id]);
    if (/^fallo_|^sin_confirmar$|^no_se_pudo/.test(r) && a === 'paused') avisos.push(`NO se pudo pausar ${f.item_id} (${f.titulo}), que la librería ya no tiene. Se reintenta en la próxima corrida; mientras tanto sigue a la venta.`);
  };
  for (const f of bajan) if (!raras.has(f.fuente)) await hacer(f, 'active', 'paused');
  if (suben.length) {
    if (await freno(query)) res.reactivar = 'freno_del_vigia';
    else {
      const no = await vetados(query);
      for (const f of suben) if (!no.has(f.isbn)) await hacer(f, 'paused', 'active');
    }
  }
  // Libros que encarecieron: el precio publicado ya no deja la ganancia. Se avisa una vez por precio nuevo.
  for (const f of items) {
    const debe = f.disponible ? precioLibreria({pvp: f.pvp, pesoG: pesoDe(f, f.peso_otra, fuentes[f.fuente]?.peso), envioEur: fuentes[f.fuente]?.envio_eur}) : null;
    if (!debe || !f.precio || debe <= f.precio * 1.03 || f.aviso_precio === debe) continue;
    res.encarecidos = (res.encarecidos ?? 0) + 1;
    avisos.push(`Encareció en ${fuentes[f.fuente]?.nombre ?? f.fuente}: ${f.titulo}, ${f.item_id}. Está a $ ${f.precio} y para dejar la misma ganancia tendría que estar a $ ${debe}. No se tocó.`);
    if (real) await query(`UPDATE ${TABLA_PUBLICADAS} SET aviso_precio=? WHERE item_id=?`, [debe, f.item_id]);
  }
  if (avisos.length && real) res.mail = await enviar({asunto: raras.size ? 'no se pudo controlar el stock de una librería' : 'novedades de stock y precio', texto: avisos.join('\n'), prefijo: 'Librerías de España'});
  log(JSON.stringify({librerias_stock: res}));
  return {res, avisos};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , pubPath, ...flags] = process.argv;
  (async () => {
    const publicadas = JSON.parse(await fs.readFile(pubPath, 'utf8'));
    const r = await correr({publicadas, query: d1Client(), ml: crearCliente(fuenteTokenD1(CUENTAS.vintage), {concurrencia: 1}), real: flags.includes('--real')});
    if (r.res.raro.length || r.avisos.some(a => a.startsWith('NO se pudo')) || r.res.mail === 'error') process.exitCode = 1;
  })().catch(e => { console.error('fallo', e.code ?? e.message); process.exit(1); });
}

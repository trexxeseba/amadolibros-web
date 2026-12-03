// Sondeo de LECTURA (03/12/2026): publicaciones de libros FUERA de catálogo, activas o pausadas, contra el filtro nuevo. No escribe nada.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES} from './lib.mjs';
import {exigirVintage} from './guardia.mjs';
import {ipRisk, ipRiskToPublish, normalizeText} from '../worker-sync/ip-risk.js';
import {textoAtributos} from '../worker-sync/ficha-gate.js';
const ml = crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 2});
await exigirVintage(ml);
const yo = await ml.get('/users/me');
const ids = [];
for (const status of ['active', 'paused']) {
  let scroll = null;
  for (let p = 0; p < 2000; p++) {
    const q = new URLSearchParams({search_type: 'scan', limit: '100', status}); if (scroll) q.set('scroll_id', scroll);
    const r = await ml.get(`/users/${yo.id}/items/search?${q}`);
    if (!r?.results?.length) break; ids.push(...r.results); scroll = r.scroll_id; if (!scroll) break;
  }
  console.log('IDS', status, ids.length);
}
console.log('TOTAL_IDS', ids.length);
const val = (it, id) => (it.attributes ?? []).filter(a => a.id === id).map(a => a.value_name).filter(Boolean).join(' ');
const ESCOLAR = /\b(escuela|escolar|educacion|educativ\w*|ensenanza|aprendizaje|texto|textos|idioma|idiomas|lengua|lenguas|curso|cursos|didactic\w*|pedagog\w*|baccalaureate|examen|examenes)\b/;
const cont = {}; let libros = 0, revisadas = 0;
for (let i = 0; i < ids.length; i += 20) {
  if (i % 2000 === 0) console.log('AVANCE', i, revisadas);
  const g = ids.slice(i, i + 20);
  let r = null;
  for (let t = 0; t < 6 && !(Array.isArray(r) && r.length === g.length && r.every(e => e?.code === 200)); t++) {
    if (t) await new Promise(ok => setTimeout(ok, 1500 * t));
    r = await ml.get(`/items?ids=${g.join(',')}&attributes=id,title,status,catalog_listing,category_id,seller_custom_field,attributes,sold_quantity`).catch(() => null);
  }
  if (!Array.isArray(r)) { console.log('SIN_LEER\t' + g.join(',')); continue; }
  for (const e of r) if (e?.code !== 200) console.log('SIN_LEER\t' + (e?.body?.id ?? '?') + '\t' + e?.code);
  for (const e of r ?? []) {
    const it = e?.body; if (e?.code !== 200 || !it) continue; revisadas++;
    if (it.catalog_listing === true || !['active', 'paused'].includes(it.status)) continue;
    const esLibro = it.category_id === 'MLU1196' || /^(ARNOIA|AMADO|HERMES|CELESA)-/.test(it.seller_custom_field ?? '');
    if (!esLibro) continue;
    libros++;
    const pub = val(it, 'BOOK_PUBLISHER') || val(it, 'PUBLISHER');
    const fmt = normalizeText(val(it, 'BOOK_FORMAT'));
    const gen = normalizeText([val(it, 'BOOK_GENRE'), val(it, 'BOOK_SUBGENRES'), val(it, 'NARRATION_TYPE')].join(' '));
    const motivo = ipRiskToPublish(it.title, pub) ?? (ipRisk(textoAtributos(it), pub) && 'atrib_' + ipRisk(textoAtributos(it), pub)) ?? (fmt && fmt !== 'fisico' ? 'formato_' + fmt : null) ?? (ESCOLAR.test(gen) ? 'escolar' : null);
    cont[it.status + ' ' + (motivo ? 'NO_PASA' : 'pasa')] = (cont[it.status + ' ' + (motivo ? 'NO_PASA' : 'pasa')] ?? 0) + 1;
    if (motivo) console.log('ELIM\t' + [it.id, it.status, motivo, it.sold_quantity ?? 0, String(it.title).replace(/\t/g, ' ')].join('\t'));
  }
}
console.log('RESUMEN', JSON.stringify({revisadas, libros_fuera_de_catalogo: libros, ...cont}));

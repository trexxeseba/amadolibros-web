// Lista las fotos de las publicaciones activas de Amado Libros. SÓLO LECTURA (GET): no cambia ninguna publicación.
//   node scripts/control-fotos/listar.mjs fotos.json
import {writeFileSync} from 'node:fs';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';

const ml = crearCliente(fuenteTokenD1(CUENTAS.libros), {concurrencia: 3}); // verifica el dueño del token con /users/me
const ids = [];
for (let scroll = null, i = 0; i < 1500; i++) {
  const q = new URLSearchParams({search_type: 'scan', status: 'active', limit: '100', ...(scroll ? {scroll_id: scroll} : {})});
  const r = await ml.get(`/users/${CUENTAS.libros.sellerId}/items/search?${q}`);
  if (!r?.results?.length) break;
  ids.push(...r.results); scroll = r.scroll_id; if (!scroll) break;
}
const items = []; let sinLeer = 0;
for (let i = 0; i < ids.length; i += 20) {
  const r = await ml.get(`/items?ids=${ids.slice(i, i + 20).join(',')}&attributes=id,title,permalink,catalog_listing,pictures`);
  for (const e of r ?? []) {
    if (e?.code !== 200) { sinLeer++; continue; }
    // En las de catálogo la foto es de la ficha de Mercado Libre: no se cambia desde la publicación.
    items.push({id: e.body.id, titulo: e.body.title, link: e.body.permalink, catalogo: e.body.catalog_listing === true, fotos: (e.body.pictures ?? []).map(p => p.id)});
  }
}
if (!ids.length || sinLeer > ids.length * 0.05) throw new Error(`lectura_incompleta: ${sinLeer} de ${ids.length}`);
writeFileSync(process.argv[2], JSON.stringify(items));
console.log(JSON.stringify({activas: ids.length, leidas: items.length, de_catalogo: items.filter(x => x.catalogo).length, fotos: items.reduce((n, x) => n + x.fotos.length, 0), sin_leer: sinLeer}));

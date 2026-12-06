// Sondeo de LECTURA (06/12/2026): verifica los 30 objetos con personajes o marcas antes de eliminarlos. No escribe nada.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES} from './lib.mjs';
import {exigirVintage} from './guardia.mjs';
const ml = crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 1});
await exigirVintage(ml);
const yo = await ml.get('/users/me');
const ids = 'MLU758642988,MLU753448252,MLU801764426,MLU720695874,MLU718833004,MLU649939359,MLU720517686,MLU721944318,MLU722113132,MLU733060424,MLU737105198,MLU737013886,MLU749298230,MLU741288680,MLU742847836,MLU748482094,MLU741314378,MLU753456424,MLU757030512,MLU757395840,MLU756293212,MLU758486912,MLU763804542,MLU758513026,MLU760800722,MLU761472960,MLU957443126,MLU1517259196'.split(',');
for (const q of ['Kuromi', 'Mjolnir', 'Stitch', 'Disney', 'Batman', 'Peppa', 'Funko', 'Hello Kitty', 'Marvel', 'Pixar', 'Sanrio', 'Lego']) {
  for (const status of ['active', 'paused']) {
    const r = await ml.get('/users/' + yo.id + '/items/search?' + new URLSearchParams({q, status, limit: '50'})).catch(e => ({__err: e.code}));
    console.log('BUSCA', q, status, r.__err ?? '', (r.results ?? []).join(','));
    for (const id of r.results ?? []) if (!ids.includes(id)) ids.push(id);
  }
}
for (let i = 0; i < ids.length; i += 20) {
  const r = await ml.get('/items?ids=' + ids.slice(i, i + 20).join(',') + '&attributes=id,title,status,sold_quantity,seller_id,price,category_id').catch(() => []);
  for (const e of r ?? []) { const it = e?.body; console.log('OBJ\t' + [it?.id, it?.status, it?.sold_quantity, it?.price, it?.category_id, String(it?.title ?? '').replace(/\t/g, ' ')].join('\t')); }
}

// Sondeo de LECTURA (06/12/2026): verifica los 30 objetos con personajes o marcas antes de eliminarlos. No escribe nada.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES} from './lib.mjs';
import {exigirVintage} from './guardia.mjs';
const ml = crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 1});
await exigirVintage(ml);
const yo = await ml.get('/users/me');
const ids = 'MLU741171800,MLU703780095,MLU703775723,MLU703752239,MLU649861525,MLU704051223,MLU704051217,MLU704038375,MLU1543587070,MLU1543690536,MLU1532326684,MLU1521885722,MLU1521284212,MLU1524215154,MLU1524202338,MLU703780087,MLU703780093,MLU703776563,MLU758642988,MLU753448252,MLU801764426,MLU720695874,MLU718833004,MLU649939359,MLU720517686,MLU721944318,MLU722113132,MLU733060424,MLU737105198,MLU737013886,MLU749298230,MLU741288680,MLU742847836,MLU748482094,MLU741314378,MLU753456424,MLU757030512,MLU757395840,MLU756293212,MLU758486912,MLU763804542,MLU758513026,MLU760800722,MLU761472960,MLU957443126,MLU1517259196'.split(',');
for (let i = 0; i < ids.length; i += 20) {
  const r = await ml.get('/items?ids=' + ids.slice(i, i + 20).join(',') + '&attributes=id,title,status,sold_quantity,seller_id,price,category_id').catch(e => (console.log('FALLO', e.code), []));
  for (const e of r ?? []) { const it = e?.body; console.log('OBJ\t' + [it?.id, it?.status, it?.sold_quantity, it?.price, it?.category_id, String(it?.title ?? '').replace(/\t/g, ' ')].join('\t')); }
}

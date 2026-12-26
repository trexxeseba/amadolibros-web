// Pone la tapa del libro como primera foto de UNA publicación de Amado Libros y saca el cartel con el punto de retiro (Seba, 26/12/2026:
// "Usar la tapa de la editorial"). Para una publicación que quedó pausada por sus fotos y no tiene ninguna del libro.
//   node scripts/control-fotos/poner-tapa.mjs <MLU…> <isbn> <tapa.jpg> <foto a sacar> <registro.json> [--aplicar]
// El ISBN tiene que ser el de la publicación. Logos y otros carteles no se tocan. Sin --aplicar sólo muestra qué haría.
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {idsDe} from './sacar.mjs';

const isbnsDe = item => (item.attributes ?? []).filter(a => ['GTIN', 'ISBN', 'SELLER_SKU'].includes(a.id)).map(a => String(a.value_name ?? '').replace(/\D/g, ''));

// Pura. {frenar: motivo} | {antes, sacadas, quedan}
export function plan(item, sacar, seller, isbn) {
  if (String(item?.seller_id) !== String(seller)) return {frenar: 'otra_cuenta'};
  if (!['paused', 'active'].includes(item.status)) return {frenar: 'estado_' + item.status};
  if (item.catalog_listing === true) return {frenar: 'ficha_de_catalogo'};
  if ((item.variations ?? []).length) return {frenar: 'tiene_variantes'};
  if (!isbnsDe(item).includes(isbn)) return {frenar: 'el_isbn_no_coincide'};
  const antes = idsDe(item);
  if (!sacar || !antes.includes(sacar)) return {frenar: 'la_foto_a_sacar_no_esta'}; // también evita repetir el cambio
  return {antes, sacadas: [sacar], quedan: antes.filter(f => f !== sacar)};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, isbn, tapa, sacar, reg] = process.argv.slice(2), aplicar = process.argv.includes('--aplicar');
  if (!/^MLU\d+$/.test(id ?? '') || !/^97[89]\d{10}$/.test(isbn ?? '')) throw new Error('faltan la publicación o el ISBN');
  const fuente = fuenteTokenD1(CUENTAS.libros), ml = crearCliente(fuente, {concurrencia: 1}), espera = ms => new Promise(r => setTimeout(r, ms));
  const leer = () => ml.get(`/items/${id}?attributes=id,seller_id,status,sub_status,catalog_listing,pictures,variations,attributes,price,available_quantity`);
  const ver = (t, i) => console.log(`${t}\t${i.status}\t${JSON.stringify(i.sub_status)}\tfotos ${i.pictures.length}`);
  const previo = await leer(), p = plan(previo, sacar, CUENTAS.libros.sellerId, isbn);
  ver('antes', previo);
  if (p.frenar) { console.log('no se toca: ' + p.frenar); process.exit(1); }
  console.log(`se sacan ${p.sacadas.length}, quedan ${p.quedan.length} y se suma la tapa adelante`);
  if (!aplicar) process.exit(0);
  const registro = existsSync(reg) ? JSON.parse(readFileSync(reg, 'utf8')) : {};
  const anotar = x => { registro[id] = {...registro[id], ...x}; writeFileSync(reg, JSON.stringify(registro, null, 1)); };
  anotar({estado: 'tapa_en_curso', fecha: new Date().toISOString(), antes: p.antes, sacadas: p.sacadas});
  const form = new FormData(); form.append('file', new Blob([readFileSync(tapa)], {type: 'image/jpeg'}), 'tapa.jpg');
  const res = await fetch('https://api.mercadolibre.com/pictures/items/upload', {method: 'POST', headers: {Authorization: 'Bearer ' + await fuente.getToken()}, body: form, signal: AbortSignal.timeout(60000)});
  const nueva = res.ok ? (await res.json())?.id : null;
  if (typeof nueva !== 'string') throw new Error('Mercado Libre no recibió la tapa: ' + res.status);
  await ml.put(`/items/${id}`, {pictures: [nueva, ...p.quedan].map(f => ({id: f}))});
  let item; for (let i = 0; i < 6; i++) { await espera(10000); item = await leer(); ver('despues', item); if (item.status === 'active') break; }
  if (item.status === 'paused' && item.available_quantity > 0) { // Mercado Libre pide cambiar las fotos para reactivarla
    try { await ml.put(`/items/${id}`, {status: 'active'}); } catch (e) { console.log('no la dejó reactivar: ' + e.code + ' ' + JSON.stringify(e.detalle ?? null)); }
    await espera(8000); item = await leer(); ver('final', item);
  }
  const ahora = idsDe(item), bien = !ahora.some(f => p.sacadas.includes(f)) && ahora.length === p.quedan.length + 1 && item.price === previo.price;
  anotar({estado: bien ? 'tapa_puesta' : 'fallo', despues: ahora, situacion: item.status, sub: item.sub_status});
  console.log(JSON.stringify({fotos_bien: bien, estado: item.status, sub_status: item.sub_status}));
  if (!bien || item.status !== 'active') process.exitCode = 1;
}

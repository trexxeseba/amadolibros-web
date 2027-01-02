// Reconciliación de Hermes con el registro compartido de publicados (vintage_publicados, en D1). APAGADA por defecto.
//
// Hermes ya reserva cada libro en D1 antes de crearlo y anota la publicación (hermes-monitor/publicar.mjs, desde el 26/12/2026).
// Lo que faltaba: si una corrida se corta después de pedir el alta y antes de anotarla, la reserva queda vencida y en duda,
// y nadie la resuelve. Con HERMES_RECONCILIAR_D1=on, antes de volver a intentar ese libro Hermes le pregunta a Mercado Libre
// (sólo lectura, por SKU) si la publicación existe:
//  - existe: la anota en D1 y en su lista, y NO la vuelve a crear;
//  - no existe (todas las búsquedas legibles y vacías): retoma su propia reserva y sigue el camino normal;
//  - no se pudo leer: el libro se salta, igual que hoy.
// Este módulo no crea, pausa ni cierra publicaciones: sólo lee de Mercado Libre y escribe en D1.
import {reservar, anotarPublicado, enDuda, PUBLICADOS} from './publicados.mjs';

export const ORIGEN = 'hermes';
const SELLER = '2341378249';
export const reconciliarEncendido = (env = process.env) => String(env.HERMES_RECONCILIAR_D1 ?? '').trim().toLowerCase() === 'on';

// ISBN de una entrada de la lista de Hermes: la misma regla del comparador (publicados-comparar.mjs).
const isbnDeEntrada = (clave, v) => { const s = String(v?.ean ?? String(clave).split(':').pop()); return /^\d{13}$/.test(s) ? s : null; };

// ids de las publicaciones de Vintage con alguno de esos SKU, o null si alguna búsqueda no se pudo leer.
// Se busca el SKU en los dos lugares donde Mercado Libre lo guarda (campo del vendedor y atributo), como hace SBS.
export async function buscarPorSku(ml, skus) {
  const ids = new Set();
  for (const sku of new Set(skus.filter(Boolean))) for (const campo of ['sku', 'seller_sku']) {
    const r = await ml.get(`/users/${SELLER}/items/search?` + new URLSearchParams({[campo]: sku, limit: '100'})).catch(() => null);
    if (!Array.isArray(r?.results) || r.results.some(x => !/^MLU\d+$/.test(String(x)))) return null;
    r.results.forEach(x => ids.add(String(x)));
  }
  return [...ids];
}

// Reserva de un libro para Hermes. Devuelve lo mismo que reservar() y, cuando el libro ya tiene publicación de Hermes
// que la lista puede no conocer, además `publicada: {itemId, ts, reconciliada}` para que quien llama la anote en su lista.
// Cualquier falla de D1 lanza: quien llama frena la tanda sin publicar.
export async function reservarConReconciliacion({query, ml, isbn, dueno, skus, ahora = Date.now()}) {
  const r = await reservar(query, {isbn, origen: ORIGEN, dueno, ahora});
  if (r.reservado || r.por.origen !== ORIGEN) return r;
  const creado = async () => Number((await query(`SELECT creado FROM ${PUBLICADOS} WHERE seller_id=? AND isbn=?`, [SELLER, String(isbn)]))[0]?.creado ?? ahora);
  // Ya anotada en D1 por una corrida anterior (se cortó entre anotar en D1 y guardar la lista).
  if (r.por.estado === 'publicado') return r.por.item_id ? {...r, publicada: {itemId: String(r.por.item_id), ts: await creado(), reconciliada: false}} : r;
  // Reserva viva de otra corrida: puede estar creándolo ahora mismo. Se salta.
  if (Number(r.por.vence) > ahora) return r;
  // Reserva vencida de Hermes sin publicación anotada: en duda. Se consulta a Mercado Libre antes de reintentar.
  const ids = await buscarPorSku(ml, skus);
  if (ids === null) return {...r, enDuda: 'busqueda_no_legible'};
  if (ids.length) {
    const item = await ml.get(`/items/${ids[0]}`).catch(() => null);
    if (String(item?.seller_id) !== SELLER) return {...r, enDuda: 'publicacion_no_legible'};
    const ts = await creado();
    if (!await anotarPublicado(query, {isbn, origen: ORIGEN, dueno, itemId: ids[0], ahora})) return {...r, enDuda: 'no_se_pudo_anotar'};
    return {...r, publicada: {itemId: ids[0], ts, reconciliada: true, otras: ids.length - 1}};
  }
  // Mercado Libre dice que no existe: se retoma la reserva propia (sólo la del mismo origen) y el alta sigue su camino.
  const r2 = await reservar(query, {isbn, origen: ORIGEN, dueno, ahora, retomar: true});
  return r2.reservado ? {...r2, retomada: true} : r2;
}

// Al arrancar: reservas de Hermes vencidas cuya publicación SÍ está en la lista (se creó y se guardó en la lista, pero
// falló la anotación en D1). Se anotan sin consultar a Mercado Libre: el dato ya lo tiene la lista.
export async function ponerAlDia({query, publicadas, dueno, ahora = Date.now()}) {
  const pendientes = (await enDuda(query, ahora)).filter(r => r.origen === ORIGEN);
  if (!pendientes.length) return {en_duda: 0, anotadas: 0};
  const lista = new Map();
  for (const [clave, v] of Object.entries(publicadas ?? {})) {
    if (!v || typeof v !== 'object' || !v.item_id) continue;
    const isbn = isbnDeEntrada(clave, v);
    if (isbn) lista.set(isbn, String(v.item_id));
  }
  let anotadas = 0;
  for (const r of pendientes) {
    const itemId = lista.get(String(r.isbn));
    if (itemId && await anotarPublicado(query, {isbn: r.isbn, origen: ORIGEN, dueno, itemId, ahora})) anotadas++;
  }
  return {en_duda: pendientes.length, anotadas};
}

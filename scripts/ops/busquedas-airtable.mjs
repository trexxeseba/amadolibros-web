/**
 * Qué búsquedas de la web ya se respondieron, según PEDIDOS de Airtable, que es
 * donde el equipo lleva la conversación. Así no hay que marcarlas dos veces.
 *
 * El teléfono se usa en memoria para confirmar que es el mismo cliente: no se
 * guarda ni se imprime.
 */
import { titleTokens, sameTitle, normalizeTitle } from '../reports/daily/cross-sales.mjs';

const BASE = 'appA7zwO1Yo0FGTvz';
const FIELDS = ['Título', 'Estado', 'Canal', 'Fecha consulta', 'Teléfono del cliente'];

// Estados en los que el cliente ya tuvo una respuesta. Un estado que no está
// acá deja la búsqueda pendiente.
const RESPONDIDA = new Set([
  'pasado al cliente', 'pasamos opciones', 'pedimos aclaracion cliente', 'sin respuesta', 'seguimiento enviado',
  're contactamos', 'esperando', 'envie pdf', 'envie prueba de impresion para que cliente vea', 'cotizado mail',
  'lo quiere', 'lo quiere espero sena', 'senado', 'comprado', 'comprado re comprado', 'recomprado', 'confirmado',
  'en camino', 'para entregar', 'pago total', 'entregado', 'no quiere', 'cancelado', 'nada de nadaaaaaaaaa',
  'se reeeditqara aun sin fecha', 'se vendio justo ese dia',
]);
const clave = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const yaRespondida = estado => RESPONDIDA.has(clave(estado));

const telefono = value => {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-8) : '';
};

export function filasPedidos(records = []) {
  return records.map(({ fields: f = {} }) => ({
    title: String(f['Título'] || '').trim(),
    estado: String(f.Estado?.name ?? f.Estado ?? '').trim(),
    canal: String(f.Canal?.name ?? f.Canal ?? '').trim(),
    fecha: String(f['Fecha consulta'] || ''),
    tel: telefono(f['Teléfono del cliente']),
  })).filter(row => row.title && row.canal.toUpperCase() !== 'VINTAGE');
}

/** Mismo cliente: alcanza con parecerse a la mitad. Sin teléfono: tiene que ser el mismo título. */
function mismoPedido(busqueda, pedido) {
  const desde = new Date(Date.parse(busqueda.created_at) - 86400000).toISOString();
  if (pedido.fecha < desde) return false;
  const tel = busqueda.contact_type === 'whatsapp' ? telefono(busqueda.contact_value) : '';
  if (!tel || !pedido.tel) return sameTitle(busqueda.query, pedido.title);
  if (tel !== pedido.tel) return false;
  if (normalizeTitle(busqueda.query) === normalizeTitle(pedido.title)) return true;
  const a = titleTokens(busqueda.query);
  const b = titleTokens(pedido.title);
  const comunes = a.filter(word => b.includes(word)).length;
  return comunes > 0 && comunes / Math.min(a.length, b.length) >= 0.5;
}

/** { respondidas: [ids], enAirtable: Set de ids cargados pero sin respuesta }. */
export function cruzar(busquedas, pedidos) {
  const respondidas = [];
  const enAirtable = new Set();
  for (const busqueda of busquedas) {
    const iguales = pedidos.filter(pedido => mismoPedido(busqueda, pedido));
    if (iguales.some(pedido => yaRespondida(pedido.estado))) respondidas.push(busqueda.id);
    else if (iguales.length) enAirtable.add(busqueda.id);
  }
  return { respondidas, enAirtable };
}

export async function leerPedidos({ token, desde, fetchImpl = fetch }) {
  if (!token) throw new Error('falta AIRTABLE_TOKEN');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) throw new Error('fecha inválida');
  const records = [];
  let offset = '';
  do {
    const params = new URLSearchParams({ filterByFormula: `IS_AFTER({Fecha consulta}, '${desde}')`, pageSize: '100' });
    for (const field of FIELDS) params.append('fields[]', field);
    if (offset) params.set('offset', offset);
    const response = await fetchImpl(`https://api.airtable.com/v0/${BASE}/PEDIDOS?${params}`, {
      headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Airtable HTTP ${response.status}`);
    const body = await response.json();
    records.push(...(body.records || []));
    offset = body.offset || '';
  } while (offset);
  return filasPedidos(records);
}

/** Deja respondidas las que ya lo están. Solo acepta ids propios y no toca las ya cerradas. */
export function sqlRespondidas(ids) {
  if (!ids.length || ids.some(id => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error('ids inválidos');
  return `UPDATE book_requests SET status='answered' WHERE status IN ('received','in_progress') AND id IN (${ids.map(id => `'${id}'`).join(',')})`;
}

// GET /api/stock-ficha?ids=MLU1,MLU2&desde=ISO&stock=1 → { agotado }
// Lo consulta la ficha al abrirse (functions/_shared/stock-live.js).
import { stockLiveStatus } from '../_shared/stock-live.js';

const HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };

export async function onRequestGet({ request, env }) {
  const db = env?.ORDERS_DB;
  if (!db) return Response.json({ agotado: false }, { headers: HEADERS });
  try {
    const status = await stockLiveStatus(db, new URL(request.url).searchParams);
    return status
      ? Response.json(status, { headers: HEADERS })
      : Response.json({ error: 'Consulta inválida.' }, { status: 400, headers: HEADERS });
  } catch (error) {
    console.error('[stock ficha]', error?.name || 'Error');
    return Response.json({ agotado: false }, { headers: HEADERS });
  }
}

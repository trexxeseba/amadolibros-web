// D1 (Cloudflare) por la API HTTP, con la misma forma que el binding de un Worker:
//   db.prepare(sql).bind(...params).all() -> { results }   y   .first() -> fila | null
// Así el parte puede usar el modelo de costos del panel (functions/_shared/panel-bi.js) desde Actions.
// SÓLO LECTURA: rechaza cualquier sentencia que no empiece con SELECT o WITH.
import { D1_DATABASE_ID } from '../../precio-ganador/src/config.mjs';

export function crearD1({
  accountId = process.env.CLOUDFLARE_ACCOUNT_ID,
  apiTokens = [process.env.CLOUDFLARE_ADMIN_API_TOKEN, process.env.CLOUDFLARE_API_TOKEN].filter(Boolean),
  fetcher = (...a) => globalThis.fetch(...a),
} = {}) {
  if (!accountId || !apiTokens.length) throw Object.assign(new Error('faltan_secretos_cloudflare'), { code: 'faltan_secretos_cloudflare' });
  async function consultar(sql, params) {
    if (!/^\s*(SELECT|WITH)\b/i.test(sql)) throw Object.assign(new Error('d1_solo_lectura'), { code: 'd1_solo_lectura' });
    let ultimo = 'd1_sin_respuesta';
    for (const token of apiTokens) {
      const res = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${D1_DATABASE_ID}/query`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql, params }), signal: AbortSignal.timeout(30000),
      }).catch(() => null);
      if (!res) { ultimo = 'd1_transporte'; continue; }
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.success === false) { ultimo = `d1_http_${res.status}`; continue; }
      return body?.result?.[0]?.results ?? [];
    }
    throw Object.assign(new Error(ultimo), { code: ultimo });
  }
  const sentencia = (sql, params = []) => ({
    bind: (...p) => sentencia(sql, p),
    all: async () => ({ results: await consultar(sql, params) }),
    first: async () => (await consultar(sql, params))[0] ?? null,
  });
  return { prepare: sql => sentencia(sql) };
}

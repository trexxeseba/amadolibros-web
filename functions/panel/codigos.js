// /panel/codigos — lista de los códigos de consulta de WhatsApp (AL-XXXX) que
// genera la web (astro-front/public/wa-ref.js → functions/api/wa-ref.js).
// Sirve para saber, sin que nadie copie nada a mano, cuántas consultas por
// WhatsApp salieron de la web y cuáles vinieron de un anuncio de Google.
// Solo lectura, con sesión del panel y en producción.
import { deriveSessionSecret, hasValidSession, resolvePanelConfig } from '../_shared/panel-auth.js';
import { WA_REFS_SCHEMA } from '../api/wa-ref.js';

const ORIGIN = 'https://www.amadolibros.com';
const DAY = 86_400_000;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Pruebas propias que no son consultas reales.
export const isTestRow = r => String(r.click_id || '').startsWith('TEST') || String(r.page || '').startsWith('/verificacion');

const FUENTES = {
  instagram: 'Instagram', instagram_ads: 'Anuncio de Instagram', facebook: 'Facebook', facebook_ads: 'Anuncio de Facebook',
  chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity', copilot: 'Copilot',
  google: 'Google, búsqueda gratis', google_ads: 'Anuncio de Google', bing: 'Bing',
};

// De dónde vino la consulta, en palabras.
export function origen(r) {
  const camp = String(r.utm_campaign || '').toLowerCase();
  if (camp === 'titulos_stock') return 'Anuncio: Títulos en stock';
  if (r.click_id) return camp ? `Anuncio de Google (${r.utm_campaign})` : 'Anuncio de Google (Shopping o Marca)';
  if (r.utm_source) return Object.hasOwn(FUENTES, r.utm_source) ? FUENTES[r.utm_source] : `Otra fuente (${r.utm_source})`;
  return 'Sin origen conocido';
}

const fecha = ms => new Intl.DateTimeFormat('es-UY', {
  timeZone: 'America/Montevideo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(new Date(ms));
const dia = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo' }).format(new Date(ms));

export function resumen(rows, now = Date.now()) {
  const reales = rows.filter(r => !isTestRow(r));
  const porOrigen = {};
  const porDia = {};
  for (const r of reales) {
    const o = origen(r);
    porOrigen[o] = (porOrigen[o] || 0) + 1;
    const d = dia(r.created_at);
    porDia[d] ??= { total: 0, google: 0 };
    porDia[d].total += 1;
    if (r.click_id) porDia[d].google += 1;
  }
  const ultimos7 = reales.filter(r => r.created_at >= now - 7 * DAY);
  return {
    total: reales.length,
    google: reales.filter(r => r.click_id).length,
    ultimos7: ultimos7.length,
    google7: ultimos7.filter(r => r.click_id).length,
    porOrigen,
    porDia,
    reales,
  };
}

export function renderPage(rows, now = Date.now()) {
  const s = resumen(rows, now);
  const dias = Object.entries(s.porDia).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14)
    .map(([d, v]) => `<tr><td>${esc(d.split('-').reverse().slice(0, 2).join('/'))}</td><td class="n">${v.total}</td><td class="n">${v.google}</td></tr>`).join('');
  const origenes = Object.entries(s.porOrigen).sort((a, b) => b[1] - a[1])
    .map(([o, n]) => `<tr><td>${esc(o)}</td><td class="n">${n}</td></tr>`).join('');
  const lista = s.reales.map(r => `<tr>
    <td>${esc(fecha(r.created_at))}</td>
    <td><b>${esc(r.ref)}</b></td>
    <td>${esc(origen(r))}</td>
    <td>${r.product_id ? `<a href="/libro/${esc(r.product_id)}" target="_blank" rel="noopener">${esc(r.product_id)}</a>` : esc(r.page || '')}</td>
  </tr>`).join('');
  const body = s.total
    ? `<p class="big"><b>${s.ultimos7}</b> consultas por WhatsApp desde la web en los últimos 7 días, <b>${s.google7}</b> de anuncios de Google.</p>
<p>Desde que empezó (27/11): ${s.total} consultas, ${s.google} de anuncios. Cuando un cliente compra, buscá su código acá para saber de dónde vino.</p>
<h2>Por día</h2><table><tr><th>Día</th><th class="n">Consultas</th><th class="n">De anuncios</th></tr>${dias}</table>
<h2>Por origen</h2><table><tr><th>Origen</th><th class="n">Consultas</th></tr>${origenes}</table>
<h2>Todos los códigos (últimos 30 días)</h2><table><tr><th>Fecha</th><th>Código</th><th>Origen</th><th>Libro</th></tr>${lista}</table>`
    : '<p>Todavía no hay códigos registrados.</p>';
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Códigos de WhatsApp</title>
<style>body{font:17px system-ui;max-width:1000px;margin:4vh auto;padding:16px;line-height:1.5}table{border-collapse:collapse;width:100%;margin:8px 0 24px}td,th{padding:8px;text-align:left;border-bottom:1px solid #ddd;vertical-align:top}.n{text-align:right}.big{font-size:20px}h2{font-size:19px;margin-top:28px}</style>
<p><a href="/panel">← Panel</a></p><h1>Códigos de WhatsApp</h1>${body}</html>`;
}

const html = (body, status = 200) => new Response(body, {
  status,
  headers: {
    'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  },
});

export function createCodesPanel() {
  return async ({ request, env }) => {
    const url = new URL(request.url);
    if (url.origin !== ORIGIN || env.APP_ENV !== 'production') return html('<p>No disponible.</p>', 403);
    const config = resolvePanelConfig(env);
    if (!config.ok || !await hasValidSession(request, await deriveSessionSecret(config.password))) return Response.redirect(`${ORIGIN}/panel`, 303);
    if (request.method !== 'GET') return html('<p>Método no permitido.</p>', 405);
    const db = env.ORDERS_DB;
    if (!db) return html('<p>Sin base de datos.</p>', 503);
    await db.prepare(WA_REFS_SCHEMA).run();
    const { results = [] } = await db
      .prepare('SELECT ref, created_at, page, product_id, click_id, click_id_type, utm_source, utm_campaign FROM wa_refs WHERE created_at >= ? ORDER BY created_at DESC LIMIT 2000')
      .bind(Date.now() - 30 * DAY)
      .all();
    return html(renderPage(results));
  };
}

export const onRequest = createCodesPanel();

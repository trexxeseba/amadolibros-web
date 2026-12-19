/**
 * /panel/busquedas — las búsquedas de libros que llegan por la web, para
 * responderlas y marcarlas desde el celular. Muestra datos de clientes: usa la
 * misma sesión que el panel y sin ella no entrega nada.
 */
import { deriveSessionSecret, hasValidSession, resolvePanelConfig } from '../_shared/panel-auth.js';
import { DESDE, SELECT_REQUESTS, escape, replyLink, stockLink, optionsLink } from '../_shared/busquedas-web.js';
import { buyList, buyListCsv, stockMatches } from '../_shared/busquedas-stock.js';
import { fetchCatalog, BASE } from '../_shared/catalog.js';
import { slugify } from '../_shared/slug.js';
import { deadlineLabel, responseDeadline } from '../../shared/book-request-deadline.js';
import { sendOptionsEmail } from '../api/_book_request_email.js';

const PENDING = new Set(['received', 'in_progress']);
const ACTIONS = Object.freeze({ buscando: 'in_progress', respondida: 'answered', reabrir: 'received' });
// Acciones que no cambian el estado del pedido: avisado (entró en stock) y
// opciones-enviadas (se le mandó la página de opciones).
const HEADERS = {
    'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer',
};

const CSS = `*{box-sizing:border-box}body{margin:0;background:#FAF6EF;color:#1F1B18;font:16px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:640px;margin:0 auto;padding:16px 14px 48px}h1{font:700 26px/1.2 Georgia,serif;margin:8px 0 4px}
.sub{margin:0 0 16px;color:#5A524B}.tabs{display:flex;gap:8px;margin-bottom:16px}
.tabs a{flex:1;min-height:44px;display:flex;align-items:center;justify-content:center;border:1px solid #E4DCCF;border-radius:999px;background:#fff;color:#1F1B18;text-decoration:none;font-weight:700}
.tabs a[aria-current]{background:#1F1B18;border-color:#1F1B18;color:#fff}
.card{background:#fff;border:1px solid #E4DCCF;border-left:5px solid #E4DCCF;border-radius:12px;padding:16px;margin-bottom:12px}
.card.late{border-left-color:#B4442A}.state{margin:0 0 6px;font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:#5A524B}
.late .state{color:#B4442A}h2{margin:0;font-size:19px;line-height:1.3}.meta{margin:4px 0 0;color:#5A524B;font-size:14px;overflow-wrap:anywhere}
.who{margin:10px 0 0;font-weight:700;overflow-wrap:anywhere}.actions{display:grid;gap:8px;margin-top:14px}
.actions a,.actions button{width:100%;min-height:48px;display:flex;align-items:center;justify-content:center;border-radius:10px;border:1px solid #E4DCCF;background:#fff;color:#1F1B18;font-family:inherit;font-size:15px;font-weight:700;text-decoration:none;cursor:pointer}
.actions .reply{background:#1a7a48;border-color:#1a7a48;color:#fff}.actions .done{background:#1F1B18;border-color:#1F1B18;color:#fff}
summary{cursor:pointer;font-weight:700;padding:12px 0}
.tabs{flex-wrap:wrap}.tabs a{flex:1 1 40%}
.box{margin-top:12px;padding:12px;border-radius:10px;background:#F3EFE7}.box.stock{background:#E8F5EC}
.box h3{margin:0 0 6px;font-size:15px}.box ul{margin:0;padding-left:18px}.box li{margin:4px 0;overflow-wrap:anywhere}
.box a{color:#1F1B18}.small{font-size:13px;color:#5A524B}
table{width:100%;border-collapse:collapse;background:#fff;font-size:14px}th,td{padding:8px;border-bottom:1px solid #E4DCCF;text-align:left;vertical-align:top}
th{font-size:12px;text-transform:uppercase;color:#5A524B}td.n{text-align:right;white-space:nowrap}`;

function document(body, status = 200) {
    return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Búsquedas | Amado Libros</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`, { status, headers: HEADERS });
}

const button = (row, action, label, cls = '') =>
    `<form method="post"><input type="hidden" name="id" value="${escape(row.id)}"><input type="hidden" name="accion" value="${action}"><button class="${cls}" type="submit">${label}</button></form>`;

function parseJson(raw, fallback) {
    try { const value = JSON.parse(raw || ''); return value ?? fallback; } catch { return fallback; }
}

function bookUrl(book) {
    return `${BASE}/libro/${encodeURIComponent(book.id)}/${slugify(book.title)}`;
}

function stockBox(row, books) {
    if (!books?.length) return '';
    const link = stockLink(row, books[0], bookUrl(books[0]));
    return `<div class="box stock"><h3>Ya lo tenemos en stock</h3><ul>${books.map(book =>
        `<li><a href="${escape(bookUrl(book))}" target="_blank" rel="noopener noreferrer">${escape(book.title)}</a>${book.author ? ` · ${escape(book.author)}` : ''}</li>`).join('')}</ul>
<div class="actions">${link ? `<a class="reply" href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${link.label}</a>` : ''}${button(row, 'avisado', 'Ya le avisé que entró')}</div></div>`;
}

function scoutBox(row, scout, origin) {
    if (!scout) return '';
    if (scout.status !== 'found') {
        return `<div class="box"><p class="small">El buscador automático no encontró ejemplares afuera${scout.status === 'error' ? ' (falló la búsqueda)' : ''}.</p></div>`;
    }
    const found = parseJson(scout.identified_json, {});
    const options = parseJson(scout.options_json, []);
    const pageUrl = `${origin}/opciones/${scout.token}`;
    const link = optionsLink(row, pageUrl);
    const identified = [found.title, found.author, found.isbn ? `ISBN ${found.isbn}` : ''].filter(Boolean).join(' · ');
    return `<div class="box"><h3>Opciones encontradas afuera (${options.length})</h3>${identified ? `<p class="small">Es: ${escape(identified)}</p>` : ''}
<ul>${options.map(option => {
        const price = option.source_price ? ` · ${escape(option.source_price)} ${escape(option.currency || '')}` : '';
        const detail = [option.condition, option.edition, option.origin].filter(Boolean).join(' · ');
        return `<li>${option.source_url ? `<a href="${escape(option.source_url)}" target="_blank" rel="noopener noreferrer">${escape(option.source || 'Ver')}</a>` : escape(option.source || '')}${price}${detail ? `<br><span class="small">${escape(detail)}</span>` : ''}</li>`;
    }).join('')}</ul>
<p class="small">El cliente ve la página sin la tienda ni el precio de origen. ${scout.sent_at ? 'Ya se la mandaste.' : ''}</p>
<div class="actions"><a href="${escape(pageUrl)}" target="_blank" rel="noopener noreferrer">Ver la página del cliente</a>${scout.sent_at ? ''
        : row.contact_type === 'email'
            ? button(row, 'mandar-correo', 'Revisé las opciones: mandárselas por correo', 'reply')
            : link ? `<a class="reply" href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${link.label}</a>${button(row, 'opciones-enviadas', 'Ya le mandé las opciones')}` : ''}</div></div>`;
}

export function card(row, now, extras = {}) {
    const pending = PENDING.has(row.status);
    const state = pending ? deadlineLabel(row.created_at, now) : { overdue: false, text: 'Respondida' };
    const working = row.status === 'in_progress';
    const reply = replyLink(row);
    const extra = [row.author_isbn, row.format, row.language,
        row.budget_uyu ? `Presupuesto $${row.budget_uyu}` : '', row.details].filter(Boolean).join(' · ');
    const received = new Date(new Date(row.created_at).getTime() - 3 * 3600000).toISOString();
    const when = `${received.slice(8, 10)}/${received.slice(5, 7)} ${received.slice(11, 16)}`;
    return `<article class="card${state.overdue ? ' late' : ''}">
<p class="state">${escape(state.text)}${working ? ' · la estás buscando' : ''}</p>
<h2>${escape(row.query)}</h2>${extra ? `<p class="meta">${escape(extra)}</p>` : ''}
<p class="who">${escape([row.contact_name, row.contact_value].filter(Boolean).join(' · ') || 'Sin contacto')}</p>
<p class="meta">${escape(row.public_code)} · llegó el ${when}</p>
${stockBox(row, extras.stock?.get(row.id))}${scoutBox(row, extras.scouts?.get(row.id), extras.origin || BASE)}
<div class="actions">${reply ? `<a class="reply" href="${escape(reply.url)}" target="_blank" rel="noopener noreferrer">${reply.label}</a>` : ''}${
    pending
        ? `${button(row, 'respondida', 'Ya la respondí', 'done')}${working ? '' : button(row, 'buscando', 'La estoy buscando')}`
        : button(row, 'reabrir', 'Volver a pendientes')
}</div></article>`;
}

function buyTable(list) {
    if (!list.length) return '<p class="sub">Todavía no hay búsquedas para comprar.</p>';
    return `<p class="sub">Lo que más se buscó en la web en los últimos 30 días sin encontrarlo, más los pedidos con contacto. Primero lo que tiene clientes esperando.</p>
<div class="actions"><a href="/panel/busquedas?ver=comprar&amp;formato=csv">Descargar la lista (CSV)</a></div>
<table><thead><tr><th>Búsqueda</th><th>Veces</th><th>Pedidos</th></tr></thead><tbody>${list.map(item => {
        const found = item.identified ? `<br><span class="small">${escape([item.identified.title, item.identified.author, item.identified.isbn].filter(Boolean).join(' · '))}</span>` : '';
        return `<tr><td>${escape(item.query)}${found}</td><td class="n">${item.searches}</td><td class="n">${item.requests}</td></tr>`;
    }).join('')}</tbody></table>`;
}

export function renderList(rows, { view = 'pendientes', now = new Date(), stock = new Map(), scouts = new Map(), origin = BASE, buy = [], notice = '' } = {}) {
    const extras = { stock, scouts, origin };
    const pending = rows.filter(row => PENDING.has(row.status));
    const current = pending.filter(row => row.created_at >= DESDE)
        .sort((a, b) => responseDeadline(a.created_at) - responseDeadline(b.created_at));
    const older = pending.filter(row => row.created_at < DESDE).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const answered = rows.filter(row => !PENDING.has(row.status)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const late = current.filter(row => deadlineLabel(row.created_at, now).overdue).length;
    const tab = (id, label) => `<a href="/panel/busquedas?ver=${id}"${view === id ? ' aria-current="page"' : ''}>${label}</a>`;
    const inStock = rows.filter(row => stock.has(row.id));
    const list = view === 'respondidas'
        ? (answered.map(row => card(row, now, extras)).join('') || '<p class="sub">Todavía no hay búsquedas respondidas.</p>')
        : view === 'en-stock'
            ? (inStock.map(row => card(row, now, extras)).join('') || '<p class="sub">Por ahora no entró ningún libro de los que pidieron.</p>')
            : view === 'comprar'
                ? buyTable(buy)
                : `${current.map(row => card(row, now, extras)).join('') || '<p class="sub">Estás al día: no hay búsquedas pendientes.</p>'}${
                    older.length ? `<details><summary>Anteriores sin marcar (${older.length})</summary>${older.map(row => card({ ...row }, now, extras)).join('')}</details>` : ''}`;
    return `<h1>Búsquedas de libros</h1>
<p class="sub">${current.length} por responder${late ? ` · <strong style="color:#B4442A">${late} fuera de plazo</strong>` : ''}</p>
${notice === 'enviado' ? '<p class="box stock">Listo, le mandamos las opciones por correo.</p>' : notice === 'error' ? '<p class="box" style="background:#fdeceb">No se pudo mandar el correo. Probá de nuevo o escribile desde tu correo.</p>' : ''}
<nav class="tabs">${tab('pendientes', 'Pendientes')}${tab('en-stock', `Ya lo tenemos${inStock.length ? ` (${inStock.length})` : ''}`)}${tab('comprar', 'Para comprar')}${tab('respondidas', 'Respondidas')}</nav>${list}`;
}

// Lecturas opcionales: si la migración 0028 todavía no está o falla algo,
// la página sigue mostrando los pedidos como antes.
async function safeAll(db, sql, params = []) {
    try {
        const statement = db.prepare(sql);
        const { results } = await (params.length ? statement.bind(...params) : statement.bind()).all();
        return Array.isArray(results) ? results : [];
    } catch {
        return [];
    }
}

async function loadScouts(db) {
    const rows = await safeAll(db, `SELECT request_id, token, status, identified_json, options_json, created_at, sent_at
        FROM book_request_scouts ORDER BY created_at DESC LIMIT 500`);
    return new Map(rows.map(row => [row.request_id, row]));
}

async function loadNotified(db) {
    const rows = await safeAll(db, 'SELECT id, stock_notified_at FROM book_requests WHERE stock_notified_at IS NOT NULL');
    return new Map(rows.map(row => [row.id, row.stock_notified_at]));
}

async function loadStockItems(context) {
    // Fuera de Preview y producción (tests, local) no se sale a buscar el catálogo.
    if (!['preview', 'production'].includes(String(context.env?.APP_ENV || ''))) return context.catalogItems || [];
    try {
        const catalog = await fetchCatalog(context);
        return Array.isArray(catalog?.items) ? catalog.items : [];
    } catch {
        return [];
    }
}

async function loadBuyList(db, scouts) {
    const since = new Date(Date.now() - 30 * 86400000 - 3 * 3600000).toISOString().slice(0, 10);
    const [misses, requests] = await Promise.all([
        safeAll(db, `SELECT query, SUM(count) AS total, COUNT(*) AS days, MAX(last_seen) AS last_seen
            FROM search_misses WHERE date >= ? GROUP BY query ORDER BY total DESC LIMIT 300`, [since]),
        safeAll(db, `SELECT r.id, r.request_type, r.query, r.created_at FROM book_requests r
            JOIN book_request_contacts c ON c.request_id = r.id WHERE r.created_at >= ?`, [`${since}T00:00:00.000Z`]),
    ]);
    const identified = new Map();
    for (const [id, scout] of scouts) {
        try { const found = JSON.parse(scout.identified_json || 'null'); if (found?.title) identified.set(id, found); } catch { /* sin datos */ }
    }
    return buyList({ misses, requests, identified });
}

export async function onRequest(context) {
    const { request, env } = context;
    if (!['GET', 'POST'].includes(request.method)) return new Response('Method Not Allowed', { status: 405 });
    const config = resolvePanelConfig(env);
    if (!config.ok || !(await hasValidSession(request, await deriveSessionSecret(config.password)))) {
        return document('<h1>Búsquedas de libros</h1><p>Para ver los pedidos, primero entrá al panel y volvé a abrir esta página.</p><div class="actions"><a class="done" href="/panel">Entrar al panel</a></div>', 401);
    }
    const db = env?.ORDERS_DB;
    if (!db) return document('<h1>Búsquedas de libros</h1><p>No disponible en este momento.</p>', 503);
    const url = new URL(request.url);
    try {
        if (request.method === 'POST') {
            const origin = request.headers.get('Origin');
            if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
            const form = await request.formData();
            const action = String(form.get('accion') || '');
            const id = String(form.get('id') || '');
            const status = ACTIONS[action];
            const at = new Date().toISOString();
            if (status) await db.prepare('UPDATE book_requests SET status=? WHERE id=?').bind(status, id).run();
            if (action === 'avisado') await db.prepare('UPDATE book_requests SET stock_notified_at=? WHERE id=?').bind(at, id).run();
            if (action === 'mandar-correo') {
                const row = await db.prepare(`${SELECT_REQUESTS} WHERE r.id=?`).bind(id).all().then(r => r.results?.[0]);
                const scout = await db.prepare("SELECT token, status, options_json, sent_at FROM book_request_scouts WHERE request_id=?").bind(id).all().then(r => r.results?.[0]);
                let sent = { ok: false };
                if (row && scout?.status === 'found' && !scout.sent_at && row.contact_type === 'email') {
                    sent = await sendOptionsEmail({
                        env, to: row.contact_value, requestId: id, name: row.contact_name, query: row.query,
                        code: row.public_code, pageUrl: `${url.origin}/opciones/${scout.token}`,
                        count: parseJson(scout.options_json, []).length || 1,
                    }).catch(() => ({ ok: false }));
                }
                if (sent.ok) {
                    await db.prepare('UPDATE book_request_scouts SET sent_at=? WHERE request_id=?').bind(at, id).run();
                    await db.prepare("UPDATE book_requests SET status='in_progress' WHERE id=? AND status='received'").bind(id).run();
                }
                return new Response(null, { status: 303, headers: { Location: `/panel/busquedas?ver=pendientes&correo=${sent.ok ? 'enviado' : 'error'}`, 'Cache-Control': 'no-store' } });
            }
            if (action === 'opciones-enviadas') {
                await db.prepare('UPDATE book_request_scouts SET sent_at=? WHERE request_id=?').bind(at, id).run();
                await db.prepare("UPDATE book_requests SET status='in_progress' WHERE id=? AND status='received'").bind(id).run();
            }
            const view = action === 'reabrir' ? 'respondidas' : action === 'avisado' ? 'en-stock' : 'pendientes';
            return new Response(null, { status: 303, headers: { Location: `/panel/busquedas?ver=${view}`, 'Cache-Control': 'no-store' } });
        }
        const requested = url.searchParams.get('ver');
        const view = ['respondidas', 'en-stock', 'comprar'].includes(requested) ? requested : 'pendientes';
        const { results } = await db.prepare(`${SELECT_REQUESTS} ORDER BY r.created_at DESC LIMIT 300`).bind().all();
        const [scouts, notified] = await Promise.all([loadScouts(db), loadNotified(db)]);
        if (view === 'comprar') {
            const buy = await loadBuyList(db, scouts);
            if (url.searchParams.get('formato') === 'csv') {
                return new Response(buyListCsv(buy), { headers: {
                    'Content-Type': 'text/csv;charset=UTF-8', 'Cache-Control': 'no-store',
                    'Content-Disposition': 'attachment; filename="lista-de-compra.csv"', 'X-Robots-Tag': 'noindex, nofollow',
                } });
            }
            return document(renderList(results || [], { view, scouts, buy, origin: url.origin }));
        }
        const rows = (results || []).map(row => ({ ...row, stock_notified_at: notified.get(row.id) || null }));
        const stock = stockMatches(rows, await loadStockItems(context));
        return document(renderList(rows, { view, scouts, stock, origin: url.origin, notice: url.searchParams.get('correo') || '' }));
    } catch (error) {
        console.error('[panel-busquedas] error', error?.name || 'Error');
        return document('<h1>Búsquedas de libros</h1><p>No pudimos leer los pedidos. Probá de nuevo en unos minutos.</p>', 503);
    }
}

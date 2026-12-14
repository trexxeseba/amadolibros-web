/**
 * /panel/busquedas — las búsquedas de libros que llegan por la web, para
 * responderlas y marcarlas desde el celular. Muestra datos de clientes: usa la
 * misma sesión que el panel y sin ella no entrega nada.
 */
import { deriveSessionSecret, hasValidSession, resolvePanelConfig } from '../_shared/panel-auth.js';
import { DESDE, SELECT_REQUESTS, escape, replyLink } from '../_shared/busquedas-web.js';
import { deadlineLabel, responseDeadline } from '../../shared/book-request-deadline.js';

const PENDING = new Set(['received', 'in_progress']);
const ACTIONS = Object.freeze({ buscando: 'in_progress', respondida: 'answered', reabrir: 'received' });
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
summary{cursor:pointer;font-weight:700;padding:12px 0}`;

function document(body, status = 200) {
    return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Búsquedas | Amado Libros</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`, { status, headers: HEADERS });
}

const button = (row, action, label, cls = '') =>
    `<form method="post"><input type="hidden" name="id" value="${escape(row.id)}"><input type="hidden" name="accion" value="${action}"><button class="${cls}" type="submit">${label}</button></form>`;

export function card(row, now) {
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
<div class="actions">${reply ? `<a class="reply" href="${escape(reply.url)}" target="_blank" rel="noopener noreferrer">${reply.label}</a>` : ''}${
    pending
        ? `${button(row, 'respondida', 'Ya la respondí', 'done')}${working ? '' : button(row, 'buscando', 'La estoy buscando')}`
        : button(row, 'reabrir', 'Volver a pendientes')
}</div></article>`;
}

export function renderList(rows, { view = 'pendientes', now = new Date() } = {}) {
    const pending = rows.filter(row => PENDING.has(row.status));
    const current = pending.filter(row => row.created_at >= DESDE)
        .sort((a, b) => responseDeadline(a.created_at) - responseDeadline(b.created_at));
    const older = pending.filter(row => row.created_at < DESDE).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const answered = rows.filter(row => !PENDING.has(row.status)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const late = current.filter(row => deadlineLabel(row.created_at, now).overdue).length;
    const tab = (id, label) => `<a href="/panel/busquedas?ver=${id}"${view === id ? ' aria-current="page"' : ''}>${label}</a>`;
    const list = view === 'respondidas'
        ? (answered.map(row => card(row, now)).join('') || '<p class="sub">Todavía no hay búsquedas respondidas.</p>')
        : `${current.map(row => card(row, now)).join('') || '<p class="sub">Estás al día: no hay búsquedas pendientes.</p>'}${
            older.length ? `<details><summary>Anteriores sin marcar (${older.length})</summary>${older.map(row => card({ ...row }, now)).join('')}</details>` : ''}`;
    return `<h1>Búsquedas de libros</h1>
<p class="sub">${current.length} por responder${late ? ` · <strong style="color:#B4442A">${late} fuera de plazo</strong>` : ''}</p>
<nav class="tabs">${tab('pendientes', 'Pendientes')}${tab('respondidas', 'Respondidas')}</nav>${list}`;
}

export async function onRequest({ request, env }) {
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
            const status = ACTIONS[form.get('accion')];
            if (status) await db.prepare('UPDATE book_requests SET status=? WHERE id=?').bind(status, String(form.get('id') || '')).run();
            const view = form.get('accion') === 'reabrir' ? 'respondidas' : 'pendientes';
            return new Response(null, { status: 303, headers: { Location: `/panel/busquedas?ver=${view}`, 'Cache-Control': 'no-store' } });
        }
        const { results } = await db.prepare(`${SELECT_REQUESTS} ORDER BY r.created_at DESC LIMIT 300`).bind().all();
        return document(renderList(results || [], { view: url.searchParams.get('ver') === 'respondidas' ? 'respondidas' : 'pendientes' }));
    } catch (error) {
        console.error('[panel-busquedas] error', error?.name || 'Error');
        return document('<h1>Búsquedas de libros</h1><p>No pudimos leer los pedidos. Probá de nuevo en unos minutos.</p>', 503);
    }
}

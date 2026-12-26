/**
 * functions/api/buscar-ahora.js
 *
 * Búsqueda en vivo de ejemplares en el exterior. Cuando el cliente deja su
 * WhatsApp o correo en la búsqueda sin resultados, la página llama acá con el
 * código del pedido recién creado; Claude busca ejemplares a la venta y la
 * página se los muestra con foto: "Estos te los podemos conseguir en unos días".
 *
 * - POST { code }: arranca la búsqueda (una sola por pedido) y responde cuando
 *   termina, en uno o dos minutos. Manda espacios mientras tanto para que la
 *   conexión no se corte; el JSON va al final.
 * - GET ?code=: lo que haya para ese pedido (si otra pestaña ya lo buscó).
 *
 * Al cliente nunca le llega la tienda, el precio, el país ni el enlace de
 * origen. Al equipo le llega en el momento el correo con todo eso y el
 * mensaje listo para seguir por WhatsApp.
 *
 * Topes de gasto (los mismos que el buscador de cada 20 minutos): 30
 * búsquedas con Claude en 24 horas, 3 por cliente en la semana, y un libro
 * ya buscado en los últimos 30 días se copia sin llamar a Claude. Solo
 * pedidos creados hace menos de 15 minutos. Sin ANTHROPIC_API_KEY, o con
 * BUSCADOR_EN_VIVO=0, no busca: el pedido queda para el buscador de siempre.
 */
import { buscarEnVivo, COPIA, opcionesParaCliente, planificar } from '../_shared/buscador-ia.js';
import { informe } from '../_shared/buscador-informe.js';

const VENTANA_MS = 15 * 60000;
const LATIDO_MS = 10000;
const DIARIO = 30;
const POR_CONTACTO = 3;
const RESEND = 'https://api.resend.com/emails';

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    });
}

function sameOrigin(request) {
    const origin = request.headers.get('Origin');
    if (!origin) return true;
    try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

const CODIGO = /^[A-Z]{2}-\d{6}-[A-Z0-9]{3,8}$/;

async function pedido(db, code) {
    return db.prepare(`SELECT r.id, r.public_code, r.query, r.author_isbn, r.format, r.language, r.request_type,
            r.status, r.created_at, c.contact_type, c.contact_value, c.contact_name
        FROM book_requests r JOIN book_request_contacts c ON c.request_id = r.id
        WHERE r.public_code = ?`).bind(code).first();
}

async function scoutDe(db, requestId) {
    return db.prepare('SELECT status, identified_json, options_json, token FROM book_request_scouts WHERE request_id = ?')
        .bind(requestId).first();
}

/** Lo que recibe la página: nunca tienda, precio, país ni enlace de origen. */
function paraCliente(scout, row) {
    if (!scout) return { status: 'none' };
    if (scout.status !== 'found') return { status: scout.status === 'not_found' ? 'not_found' : 'error' };
    const options = opcionesParaCliente(scout, { query: row.query, code: row.public_code });
    if (!options.length) return { status: 'not_found' };
    return { status: 'found', options, page: `/opciones/${scout.token}` };
}

function token() {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function recientes(db, ahora) {
    const desde = new Date(ahora.getTime() - 30 * 86400000).toISOString();
    const { results } = await db.prepare(`SELECT s.created_at, s.status, s.identified_json, s.options_json, s.model,
            r.query, r.author_isbn, c.contact_value
        FROM book_request_scouts s JOIN book_requests r ON r.id = s.request_id
        LEFT JOIN book_request_contacts c ON c.request_id = s.request_id
        WHERE s.created_at >= ?
        UNION ALL
        SELECT l.started_at, 'en_curso', NULL, NULL, 'vivo', r.query, r.author_isbn, c.contact_value
        FROM book_request_live l JOIN book_requests r ON r.id = l.request_id
        LEFT JOIN book_request_contacts c ON c.request_id = l.request_id
        LEFT JOIN book_request_scouts s ON s.request_id = l.request_id
        WHERE s.request_id IS NULL AND l.started_at >= ?
        ORDER BY 1 DESC`).bind(desde, desde).all();
    return results || [];
}

async function guardar(db, { requestId, status, identified, options, modelo, ahora }) {
    const t = token();
    await db.prepare(`INSERT OR IGNORE INTO book_request_scouts
            (request_id, token, status, identified_json, options_json, model, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(requestId, t, status, identified, options, modelo, ahora.toISOString()).run();
    return scoutDe(db, requestId);
}

async function avisarEquipo(env, row, scout, fetchFn) {
    const apiKey = String(env?.RESEND_API_KEY || '').trim();
    const from = String(env?.SALES_NOTIFICATION_FROM || '').trim();
    const to = String(env?.SALES_NOTIFICATION_TO || '').split(',').map(v => v.trim()).filter(Boolean);
    if (!apiKey || !from || !to.length || !scout) return;
    const cuerpo = `El cliente ya vio estas opciones en la web, sin tienda ni precio. Falta confirmarle precio y plazo.\n\n${
        informe([{ ...row, ...scout, created_at: new Date().toISOString(), sent_at: null }])}`;
    try {
        await fetchFn(RESEND, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `buscar-ahora-${row.id}` },
            body: JSON.stringify({ from, to, subject: `Búsqueda en vivo: ${row.query} (${row.public_code})`, text: cuerpo }),
            signal: AbortSignal.timeout(8000),
        });
    } catch {
        // El correo nunca frena lo que ve el cliente; el pedido queda en el panel.
    }
}

export function createBuscarAhora({ getNow = () => new Date(), buscar = buscarEnVivo, fetchFn = fetch } = {}) {
    return async function onRequest(context) {
        const { request, env } = context;
        const db = env?.ORDERS_DB;
        if (!db || typeof db.prepare !== 'function') return json({ status: 'unavailable' }, 503);
        if (!sameOrigin(request)) return json({ status: 'forbidden' }, 403);

        if (request.method === 'GET') {
            const code = String(new URL(request.url).searchParams.get('code') || '').trim().toUpperCase();
            if (!CODIGO.test(code)) return json({ status: 'none' }, 400);
            const row = await pedido(db, code);
            if (!row) return json({ status: 'none' }, 404);
            const scout = await scoutDe(db, row.id);
            if (scout) return json(paraCliente(scout, row));
            const vivo = await db.prepare('SELECT 1 AS x FROM book_request_live WHERE request_id = ?').bind(row.id).first();
            return json({ status: vivo ? 'searching' : 'none' });
        }
        if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });

        let body;
        try { body = await request.json(); } catch { return json({ status: 'none' }, 400); }
        const code = String(body?.code || '').trim().toUpperCase();
        if (!CODIGO.test(code)) return json({ status: 'none' }, 400);

        const ahora = getNow();
        const row = await pedido(db, code);
        if (!row) return json({ status: 'none' }, 404);
        const scout = await scoutDe(db, row.id);
        if (scout) return json(paraCliente(scout, row));

        const apiKey = String(env?.ANTHROPIC_API_KEY || '').trim();
        const reciente = ahora.getTime() - Date.parse(row.created_at) <= VENTANA_MS;
        const tipoOk = !String(row.request_type).startsWith('exterior-') && row.request_type !== 'digital';
        if (!apiKey || env?.BUSCADOR_EN_VIVO === '0' || !reciente || !tipoOk || row.status !== 'received') {
            return json({ status: 'later' });
        }

        const enVivo = await db.prepare('SELECT 1 AS x FROM book_request_live WHERE request_id = ?').bind(row.id).first();
        if (enVivo) return json({ status: 'searching' });

        const plan = planificar({
            pendientes: [row], recientes: await recientes(db, ahora), ahora, tope: 1, diario: DIARIO, porContacto: POR_CONTACTO,
        });
        if (plan.copiar.length) {
            const { previo } = plan.copiar[0];
            const modelo = String(previo.model || '').startsWith(COPIA) ? previo.model : `${COPIA}:${previo.model || ''}`;
            const copia = await guardar(db, { requestId: row.id, status: previo.status, identified: previo.identified_json || '{}',
                options: previo.options_json || '[]', modelo, ahora });
            context.waitUntil?.(avisarEquipo(env, row, copia, fetchFn));
            return json(paraCliente(copia, row));
        }
        if (!plan.buscar.length) return json({ status: 'later' });

        // Candado: una sola búsqueda en vivo por pedido.
        const lock = await db.prepare('INSERT OR IGNORE INTO book_request_live (request_id, started_at) VALUES (?, ?)')
            .bind(row.id, ahora.toISOString()).run();
        if (!Number(lock?.meta?.changes)) return json({ status: 'searching' });

        const enc = new TextEncoder();
        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const latido = setInterval(() => { writer.write(enc.encode(' ')).catch(() => {}); }, LATIDO_MS);
        const trabajo = (async () => {
            let salida = { status: 'later' };
            try {
                const { resultado, modelo } = await buscar({ apiKey, row, fetchFn });
                const options = resultado?.options || [];
                const guardado = await guardar(db, {
                    requestId: row.id, status: options.length ? 'found' : 'not_found',
                    identified: JSON.stringify(resultado?.identified || {}), options: JSON.stringify(options), modelo, ahora: getNow(),
                });
                salida = paraCliente(guardado, row);
                await avisarEquipo(env, row, guardado, fetchFn);
            } catch {
                // Sin guardar nada: en 15 minutos lo toma el buscador de siempre.
                salida = { status: 'later' };
            } finally {
                clearInterval(latido);
                try { await writer.write(enc.encode(JSON.stringify(salida))); await writer.close(); } catch { /* el cliente se fue */ }
            }
        })();
        context.waitUntil?.(trabajo);
        return new Response(readable, {
            status: 200,
            headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
        });
    };
}

export const onRequest = createBuscarAhora();

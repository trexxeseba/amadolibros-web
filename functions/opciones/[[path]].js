/**
 * /opciones/<token> — los ejemplares que el buscador encontró afuera para el
 * pedido de un cliente. Página privada (enlace con token, noindex) que el
 * equipo le manda por WhatsApp desde /panel/busquedas.
 *
 * Nunca muestra la tienda de origen, su enlace ni su precio: eso lo ve el
 * equipo en el panel. El precio se confirma por WhatsApp.
 */
import { faviconHeadHtml } from '../_shared/brand.js';
import { fotosDeOpciones, tapaDeReferencia } from '../_shared/tapa-referencia.js';
import { whatsappHref } from '../../shared/whatsapp-messages.js';

const HEADERS = {
    'Content-Type': 'text/html;charset=UTF-8',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
};
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function safeImage(url) {
    try {
        const parsed = new URL(String(url || ''));
        return parsed.protocol === 'https:' ? parsed.toString() : '';
    } catch {
        return '';
    }
}

function parseJson(raw, fallback) {
    try { const value = JSON.parse(raw || ''); return value ?? fallback; } catch { return fallback; }
}

/** Plazo que se comunica según el país del ejemplar. */
export function deliveryText(origin) {
    return /espa/i.test(String(origin || ''))
        ? 'Llega en 12 a 18 días'
        : 'Te confirmamos el plazo de entrega';
}

export const CSS = `*{box-sizing:border-box}body{margin:0;background:#FAF6EF;color:#1F1B18;font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:760px;margin:0 auto;padding:20px 16px 56px}
.brand{font:700 18px Georgia,serif;color:#B4442A;text-decoration:none}
h1{font:700 28px/1.2 Georgia,serif;margin:18px 0 6px}.sub{margin:0 0 18px;color:#5A524B}
.book{margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#fff;border:1px solid #E4DCCF}
.book strong{display:block;font-size:18px}.book span{color:#5A524B;font-size:14px}
.grid{display:grid;gap:14px}
.option{display:grid;grid-template-columns:120px 1fr;gap:14px;padding:14px;border-radius:14px;background:#fff;border:1px solid #E4DCCF;break-inside:avoid}
.option img,.noimg{width:120px;height:160px;object-fit:contain;border-radius:8px;background:#F3EFE7}
.option figure{margin:0}.option figcaption{margin-top:4px;font-size:12px;line-height:1.3;text-align:center;color:#5A524B}
.noimg{display:flex;align-items:center;justify-content:center;padding:8px;text-align:center;font-size:13px;color:#5A524B}
.option h2{margin:0 0 4px;font-size:18px;line-height:1.3}.option p{margin:2px 0;font-size:14px;color:#5A524B}
.option .when{color:#117a37;font-weight:700}.option .num{font-size:12px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#B4442A}
.cta{display:inline-flex;margin-top:10px;min-height:44px;align-items:center;padding:.6rem 1rem;border-radius:10px;background:#1a7a48;color:#fff;font-weight:800;text-decoration:none}
.foot{margin-top:22px;display:flex;flex-wrap:wrap;gap:10px}
.foot a,.foot button{min-height:46px;display:inline-flex;align-items:center;padding:.6rem 1rem;border-radius:10px;border:1px solid #E4DCCF;background:#fff;color:#1F1B18;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}
.note{margin-top:18px;font-size:14px;color:#5A524B}
@media (max-width:520px){.option{grid-template-columns:90px 1fr}.option img,.noimg{width:90px;height:120px}}
@media print{.foot,.cta{display:none}body{background:#fff}.option{border-color:#ccc}}`;

function page(body, status = 200) {
    return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Opciones para tu búsqueda | Amado Libros</title>${faviconHeadHtml()}<style>${CSS}</style></head><body><main><a class="brand" href="/">Amado Libros</a>${body}</main></body></html>`, { status, headers: HEADERS });
}

function notFound() {
    return page(`<h1>No encontramos esta página</h1><p class="sub">Puede que el enlace esté incompleto. Escribinos y te ayudamos con tu búsqueda.</p>
<div class="foot"><a href="${escape(whatsappHref('Hola, quería consultar por las opciones de mi búsqueda en Amado Libros.'))}">Escribinos por WhatsApp</a></div>`, 404);
}

export function renderOptions({ request, scout, cover = '' }) {
    const found = parseJson(scout.identified_json, {});
    const options = parseJson(scout.options_json, []).filter(option => option && typeof option === 'object');
    const title = found.title || request.query;
    const identity = [found.author, found.publisher, found.year, found.isbn ? `ISBN ${found.isbn}` : ''].filter(Boolean).join(' · ');
    const fotos = fotosDeOpciones(options.map(o => ({ image_url: safeImage(o.image_url) })), safeImage(found.cover_url) || safeImage(cover));
    const cards = options.map((option, index) => {
        const { image, reference } = fotos[index];
        const details = [option.edition, option.binding, option.language].filter(Boolean).join(' · ');
        const message = `Hola, quiero la opción ${index + 1} de mi búsqueda "${request.query}" (código ${request.public_code}): ${option.title || title}${option.condition ? `, ${option.condition}` : ''}. ¿Me confirman el precio?`;
        return `<article class="option"><figure>${image
            ? `<img src="${escape(image)}" alt="${escape(option.title || title)}" loading="lazy" referrerpolicy="no-referrer">${reference ? '<figcaption>Imagen de referencia</figcaption>' : ''}`
            : '<div class="noimg">Te mandamos la foto por WhatsApp</div>'}</figure>
<div><p class="num">Opción ${index + 1}</p><h2>${escape(option.title || title)}</h2>
${details ? `<p>${escape(details)}</p>` : ''}${option.condition ? `<p>Estado: ${escape(option.condition)}</p>` : ''}
<p>Viene del exterior</p><p class="when">${escape(deliveryText(option.origin))}</p>
<a class="cta" href="${escape(whatsappHref(message))}" target="_blank" rel="noopener noreferrer">Quiero esta</a></div></article>`;
    }).join('\n');
    const general = whatsappHref(`Hola, vi las opciones de mi búsqueda "${request.query}" (código ${request.public_code}) y quería consultar.`);
    return `<h1>Encontramos estos ejemplares para vos</h1>
<p class="sub">Elegí el que te guste y te lo traemos. El precio te lo confirmamos por WhatsApp, sin compromiso.</p>
<div class="book"><strong>${escape(title)}</strong>${identity ? `<span>${escape(identity)}</span>` : ''}</div>
${options.length ? `<div class="grid">${cards}</div>` : '<p class="sub">Seguimos buscándolo. Te escribimos apenas tengamos una opción.</p>'}
<p class="note">Código de tu búsqueda: ${escape(request.public_code)}. Las opciones pueden cambiar porque son ejemplares únicos: cuanto antes nos digas, mejor.</p>
<div class="foot"><a href="${escape(general)}" target="_blank" rel="noopener noreferrer">Consultar por WhatsApp</a><button type="button" onclick="window.print()">Guardar en PDF</button></div>`;
}

export async function onRequest({ request, env }) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    const token = new URL(request.url).pathname.split('/').filter(Boolean)[1] || '';
    if (!TOKEN_RE.test(token)) return notFound();
    const db = env?.ORDERS_DB;
    if (!db || typeof db.prepare !== 'function') return page('<h1>No disponible por un momento</h1><p class="sub">Probá de nuevo en unos minutos.</p>', 503);
    try {
        const row = await db.prepare(`SELECT s.token, s.status, s.identified_json, s.options_json, r.query, r.public_code
            FROM book_request_scouts s JOIN book_requests r ON r.id = s.request_id WHERE s.token = ?`).bind(token).first();
        if (!row || row.status !== 'found') return notFound();
        const found = parseJson(row.identified_json, {});
        const options = parseJson(row.options_json, []);
        const faltaFoto = !safeImage(found.cover_url) && Array.isArray(options) && options.some(o => o && !safeImage(o.image_url));
        const cover = faltaFoto ? await tapaDeReferencia({ title: found.title || row.query, author: found.author, isbn: found.isbn }) : '';
        return page(renderOptions({ request: row, scout: row, cover }));
    } catch (error) {
        console.error('[opciones] error', error?.name || 'Error');
        return page('<h1>No disponible por un momento</h1><p class="sub">Probá de nuevo en unos minutos.</p>', 503);
    }
}

// /te-lo-conseguimos y /te-lo-conseguimos/<libro>: libros que nos pidieron por
// la web y que ya sabemos dónde conseguir (reglas en _shared/te-lo-conseguimos.js).
import { conseguimosBooks, renderConseguimosBook, renderConseguimosHub } from '../_shared/te-lo-conseguimos.js';

const html = (body, status = 200) => new Response(body, {
  status,
  headers: {
    'content-type': 'text/html;charset=UTF-8',
    'cache-control': status === 200 ? 'public, max-age=3600' : 'no-store',
  },
});

const notFound = () => new Response('Página no encontrada.', {
  status: 404,
  headers: { 'content-type': 'text/plain;charset=UTF-8', 'cache-control': 'no-store' },
});

export async function loadConseguimos(db) {
  if (!db || typeof db.prepare !== 'function') return [];
  try {
    const { results } = await db.prepare(`SELECT identified_json, options_json, sent_at, created_at
        FROM book_request_scouts WHERE status = 'found' AND sent_at IS NOT NULL
        ORDER BY sent_at DESC LIMIT 1000`).bind().all();
    return conseguimosBooks(results || []);
  } catch {
    return [];
  }
}

export async function onRequestGet(ctx) {
  const parts = [].concat(ctx.params?.path || []).filter(Boolean);
  if (parts.length > 1) return notFound();
  const books = await loadConseguimos(ctx.env?.ORDERS_DB);
  if (parts.length === 0) return html(renderConseguimosHub(books));
  const book = books.find(item => item.slug === String(parts[0]).toLowerCase());
  return book ? html(renderConseguimosBook(book)) : notFound();
}

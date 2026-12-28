// Baja del aviso de stock: /api/stock-waitlist-baja?t=<token>
//
// - GET muestra una página con un botón. No toca la base: los filtros de correo
//   que abren los enlaces antes que la persona no dan de baja a nadie.
// - POST borra la fila de ese token (el correo deja de estar guardado). Lo usan
//   el botón de la página y el "Cancelar suscripción" del programa de correo
//   (cabecera List-Unsubscribe-Post, RFC 8058).
// - La respuesta es la misma exista o no el token: no sirve para averiguar nada.
// - Apagado salvo que AVISO_AGOTADOS_BAJA valga "1": responde 404.
import { whatsappHref } from '../../shared/whatsapp-messages.js';
import { BAJA_PATH, BAJA_TOKEN_RE, bajaEnabled } from './_stock_waitlist_handler.js';

const HELP_HREF = whatsappHref('Hola, quiero dejar de recibir el aviso de un libro que estaba esperando.');

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function page({ title, body, status = 200 }) {
  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(title)} | Amado Libros</title>
  <style>
    body{font-family:Arial,sans-serif;color:#222;line-height:1.5;margin:0;background:#faf7f2}
    main{max-width:34rem;margin:0 auto;padding:2.5rem 1.25rem}
    h1{font-size:1.5rem;margin:0 0 .75rem}
    button,.btn{display:inline-block;padding:.8rem 1.2rem;background:#a94e3d;color:#fff;border:0;
      border-radius:.4rem;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}
    p{margin:.75rem 0}
    a{color:#a94e3d}
  </style>
</head>
<body><main>
  <h1>${escapeHtml(title)}</h1>
  ${body}
</main></body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html;charset=UTF-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

const helpLine = `<p>Si preferís, escribinos por <a href="${escapeHtml(HELP_HREF)}" rel="noopener noreferrer">WhatsApp</a> y lo resolvemos con vos.</p>`;

export function createStockWaitlistBajaHandler() {
  return async function onRequest(context) {
    const { request, env } = context;
    if (!bajaEnabled(env)) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
    }

    const token = new URL(request.url).searchParams.get('t') || '';
    if (!BAJA_TOKEN_RE.test(token)) {
      return page({
        status: 400,
        title: 'Este enlace está incompleto',
        body: `<p>Abrí el enlace de baja desde el correo que te mandamos, completo.</p>${helpLine}`,
      });
    }

    if (request.method === 'GET') {
      return page({
        title: 'Dejar de esperar este aviso',
        body: `<p>Con un toque borramos tu correo de este aviso. Podés volver a pedirlo cuando quieras desde la ficha del libro.</p>
  <form method="post" action="${escapeHtml(`${BAJA_PATH}?t=${token}`)}">
    <button type="submit">Darme de baja</button>
  </form>`,
      });
    }

    const db = env?.ORDERS_DB;
    try {
      if (!db) throw new Error('ORDERS_DB_MISSING');
      await db.prepare('DELETE FROM stock_waitlist WHERE unsubscribe_token=?').bind(token).run();
    } catch (error) {
      console.error('[stock-waitlist-baja] D1 error', typeof error?.name === 'string' ? error.name : 'Error');
      return page({
        status: 503,
        title: 'Probá de nuevo en un rato',
        body: `<p>En este momento no pudimos procesar la baja.</p>${helpLine}`,
      });
    }
    return page({
      title: 'Listo, ya te dimos de baja',
      body: `<p>Borramos tu correo de este aviso. Gracias por pasar por Amado Libros.</p>
  <p><a class="btn" href="/catalogo">Ver el catálogo</a></p>`,
    });
  };
}

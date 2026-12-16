import { BASE } from './catalog.js';
import { buildWhatsAppMessage, whatsappHref } from '../../shared/whatsapp-messages.js';

// Quien llega a una dirección vieja casi siempre buscaba un libro: además del
// catálogo, se le ofrece que lo busquemos y una consulta por WhatsApp.
const GONE_WHATSAPP_HREF = whatsappHref(buildWhatsAppMessage({
    motive: 'Busco un libro',
    closing: 'Entré a un enlace viejo de la web y estoy buscando un libro. ¿Me ayudan a encontrarlo? Gracias.',
}));

/**
 * Respuesta compartida para URLs legacy eliminadas sin equivalente actual.
 * 410 permite a crawlers entender que la desaparición es permanente.
 */
export function goneResponse({
    message = 'Buscá el libro en el catálogo actualizado o pedinos que lo busquemos por vos.',
    cacheSeconds = 86400,
} = {}) {
    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Página no disponible — Amado Libros</title>
  <meta name="robots" content="noindex, nofollow">
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:600px;margin:4rem auto;padding:1rem;text-align:center;color:#1e293b}
    a{color:#B4442A;text-decoration:none}a:hover{text-decoration:underline}
    .acciones{display:flex;flex-direction:column;gap:.75rem;align-items:center}
    .acciones a{display:inline-flex;min-height:48px;align-items:center;justify-content:center;padding:.75rem 1.25rem;border-radius:.75rem;font-weight:700;min-width:16rem}
    .acciones .principal{background:#1F1B18;color:#fff}
    .acciones .secundario{border:1px solid #E4DCCF;color:#1F1B18}
    .acciones .wa{background:#25D366;color:#fff}
    .acciones a:hover{text-decoration:none;opacity:.88}
  </style>
</head>
<body>
  <h1 style="font-size:1.5rem;margin-bottom:1rem">Esta página ya no existe</h1>
  <p style="color:#64748b;margin-bottom:1.5rem">${message}</p>
  <div class="acciones">
    <a class="principal" href="${BASE}/catalogo">Ir al catálogo de Amado Libros</a>
    <a class="secundario" href="${BASE}/pedir-libro/?tipo=exacto">Pedir un libro por encargo</a>
    <a class="wa" href="${GONE_WHATSAPP_HREF}" target="_blank" rel="noopener noreferrer">Consultar por WhatsApp</a>
  </div>
</body>
</html>`;

    return new Response(html, {
        status: 410,
        headers: {
            'content-type': 'text/html;charset=UTF-8',
            'cache-control': `public, max-age=${cacheSeconds}`,
            'x-robots-tag': 'noindex, nofollow',
        },
    });
}

// /te-lo-traemos y /te-lo-traemos/<autor>: ejemplares que traemos por encargo.
import { renderTraemosAuthorPage, renderTraemosHubPage, traemosAuthor } from '../_shared/te-lo-traemos.js';

const html = (body, status = 200) => new Response(body, {
  status,
  headers: {
    'content-type': 'text/html;charset=UTF-8',
    'cache-control': status === 200 ? 'public, max-age=3600' : 'no-store',
  },
});

export function onRequestGet(ctx) {
  const parts = [].concat(ctx.params?.path || []).filter(Boolean);
  if (parts.length === 0) return html(renderTraemosHubPage());
  const author = parts.length === 1 ? traemosAuthor(parts[0]) : null;
  if (!author) {
    return new Response('Página no encontrada.', {
      status: 404,
      headers: { 'content-type': 'text/plain;charset=UTF-8', 'cache-control': 'no-store' },
    });
  }
  return html(renderTraemosAuthorPage(author));
}

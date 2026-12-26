// CATALOGO-EDGE-HTML-1 — la página armada de /catalogo se guarda en la caché
// de Cloudflare como máximo 60 segundos, y sólo cuando es seguro compartirla.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequest, edgeHtmlCacheKey, edgeHtmlTtlSeconds, EDGE_HTML_MAX_TTL_SECONDS,
} from '../catalogo.js';
import { CATALOG_URL, PAUSED_MANIFEST_URL, PRODUCTION_MANIFEST_URL } from '../_shared/catalog.js';

function buildCatalog(count = 60) {
  const items = [];
  for (let i = 1; i <= count; i++) {
    items.push({
      id: `MLU${String(i).padStart(4, '0')}`, title: `Libro de prueba ${i}`, author: `Autor ${i}`,
      isbn: `978000000${String(i).padStart(4, '0')}`, price: 1000 + i, status: 'active',
      available_quantity: 1, thumbnail: '', pictures: [], permalink: `https://x/MLU${i}`,
    });
  }
  return { total: items.length, items };
}

let stored;
let catalogReads;

function installCaches() {
  stored = new Map();
  catalogReads = 0;
  globalThis.caches = {
    default: {
      async match(request) {
        if (request.url === CATALOG_URL) { catalogReads += 1; return Response.json(buildCatalog()); }
        if (request.url === PAUSED_MANIFEST_URL || request.url === PRODUCTION_MANIFEST_URL) {
          return Response.json({ current: null, previous: null });
        }
        const copy = stored.get(request.url);
        return copy ? copy.clone() : null;
      },
      async put(request, response) { stored.set(request.url, response.clone()); },
    },
  };
}

function ctxFor(url, env = {}) {
  const pending = [];
  return {
    ctx: { request: new Request(url), params: {}, env: { APP_ENV: 'test', ...env }, waitUntil: p => pending.push(p) },
    settle: () => Promise.all(pending),
  };
}

async function visit(url, env) {
  const { ctx, settle } = ctxFor(url, env);
  const response = await onRequest(ctx);
  await settle();
  const html = response.status === 200 ? await response.text() : '';
  return { response, html };
}

test.beforeEach(installCaches);

test('la segunda visita sale de la caché y no vuelve a leer el catálogo', async () => {
  const first = await visit('https://www.amadolibros.com/catalogo');
  assert.equal(first.response.status, 200);
  assert.equal(first.response.headers.get('x-edge-html-cache'), 'MISS');
  const readsAfterFirst = catalogReads;
  assert.ok(stored.size === 1, 'se guardó una copia de la página');

  const second = await visit('https://www.amadolibros.com/catalogo');
  assert.equal(second.response.headers.get('x-edge-html-cache'), 'HIT');
  assert.equal(second.html, first.html, 'misma página');
  assert.equal(catalogReads, readsAfterFirst, 'no se leyó el catálogo de nuevo');
});

test('la copia guardada vence a los 60 segundos como máximo', async () => {
  await visit('https://www.amadolibros.com/catalogo');
  const [copy] = [...stored.values()];
  const max = Number(copy.headers.get('cache-control').match(/max-age=(\d+)/)[1]);
  assert.ok(max > 0 && max <= EDGE_HTML_MAX_TTL_SECONDS && EDGE_HTML_MAX_TTL_SECONDS === 60, `max-age ${max}`);
});

test('el vencimiento nunca pasa de 60 s, respeta un max-age menor y descarta lo no compartible', () => {
  const r = (status, cc, extra = {}) => new Response('x', { status, headers: { 'cache-control': cc, ...extra } });
  assert.equal(edgeHtmlTtlSeconds(r(200, 'public, max-age=3600')), 60);
  assert.equal(edgeHtmlTtlSeconds(r(200, 'public, max-age=20')), 20, 'recortado por el cambio de promo');
  assert.equal(edgeHtmlTtlSeconds(r(200, 'no-store')), 0);
  assert.equal(edgeHtmlTtlSeconds(r(200, 'private, max-age=60')), 0);
  assert.equal(edgeHtmlTtlSeconds(r(503, 'public, max-age=60')), 0);
  assert.equal(edgeHtmlTtlSeconds(r(200, 'public, max-age=60', { 'set-cookie': 'a=b' })), 0);
  assert.equal(edgeHtmlTtlSeconds(r(200, '')), 0);
});

test('búsquedas y parámetros de seguimiento no se guardan ni se sirven de la caché', async () => {
  for (const q of ['?q=lacan', '?utm_source=ig', '?fbclid=abc', '?_card_variants=1', '?categoria=psicologia&utm_x=1']) {
    installCaches();
    const { response } = await visit(`https://www.amadolibros.com/catalogo${q}`);
    assert.equal(stored.size, 0, `no se guardó ${q}`);
    assert.notEqual(response.headers.get('x-edge-html-cache'), 'HIT');
  }
});

test('Preview y cualquier otro dominio nunca guardan', async () => {
  for (const host of ['https://amado-preview.pages.dev', 'http://localhost:8788', 'https://example.com']) {
    installCaches();
    const { response } = await visit(`${host}/catalogo`);
    assert.equal(stored.size, 0, host);
    assert.equal(response.headers.get('x-edge-html-cache'), null, host);
  }
});

test('el apagado de emergencia desactiva la caché', async () => {
  const { response } = await visit('https://www.amadolibros.com/catalogo', { CATALOGO_PAGE_CACHE_OFF: '1' });
  assert.equal(stored.size, 0);
  assert.equal(response.headers.get('x-edge-html-cache'), null);
});

test('páginas y filtros distintos tienen copias distintas; el orden de los parámetros no importa', async () => {
  await visit('https://www.amadolibros.com/catalogo?page=2');
  await visit('https://www.amadolibros.com/catalogo?disponibilidad=disponibles&orden=precio-asc');
  await visit('https://www.amadolibros.com/catalogo');
  assert.equal(stored.size, 3);
  const a = edgeHtmlCacheKey(new Request('https://www.amadolibros.com/catalogo?orden=precio-asc&disponibilidad=disponibles')).url;
  const b = edgeHtmlCacheKey(new Request('https://www.amadolibros.com/catalogo?disponibilidad=disponibles&orden=precio-asc')).url;
  assert.equal(a, b);
  assert.notEqual(a, edgeHtmlCacheKey(new Request('https://www.amadolibros.com/catalogo')).url);
});

test('una redirección o un error no se guardan', async () => {
  const redirect = await visit('https://www.amadolibros.com/catalogo?page=1');
  assert.equal(redirect.response.status, 301);
  assert.equal(stored.size, 0);
});

test('si la caché falla, la página se sirve igual', async () => {
  globalThis.caches = { default: { async match() { throw new Error('caída'); }, async put() { throw new Error('caída'); } } };
  const { ctx } = ctxFor('https://www.amadolibros.com/catalogo');
  // sin catálogo disponible responde 503 controlado, no revienta
  const response = await onRequest(ctx);
  assert.ok([200, 503].includes(response.status));
});

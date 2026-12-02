import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PANEL_AUTH_CONSTANTS,
  clearedSessionCookieHeader,
  createSessionToken,
  deriveSessionSecret,
  renewedSessionCookieHeader,
  verifySessionToken,
} from '../_shared/panel-auth.js';
import { onRequest as panelMiddleware } from '../panel/_middleware.js';

const {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  PASSKEY_SESSION_TTL_SECONDS,
  SESSION_RENEW_AFTER_SECONDS,
} = PANEL_AUTH_CONSTANTS;

const PASSWORD = 'clave-de-prueba-larga';
const DAY = 24 * 60 * 60;
const NOW = Date.UTC(2026, 11, 2, 13, 13, 0);

function requestWith(token, { method = 'GET', path = '/panel/reposicion' } = {}) {
  const headers = token ? { cookie: `otra=1; ${SESSION_COOKIE_NAME}=${token}` } : {};
  return new Request(`https://www.amadolibros.com${path}`, { method, headers });
}

/** Token al que le quedan `remainingSeconds` de vida en el instante NOW. */
async function tokenWithRemaining(secret, remainingSeconds) {
  return createSessionToken(secret, { now: NOW, ttlSeconds: remainingSeconds });
}

function tokenFromCookie(header) {
  return header.split(';')[0].split('=').slice(1).join('=');
}

test('la sesión larga usada después de un día se renueva por 30 días', async () => {
  const secret = await deriveSessionSecret(PASSWORD);
  const token = await tokenWithRemaining(secret, 20 * DAY);

  const header = await renewedSessionCookieHeader(requestWith(token), secret, { now: NOW });

  assert.match(header, new RegExp(`^${SESSION_COOKIE_NAME}=`));
  assert.match(header, new RegExp(`Max-Age=${PASSKEY_SESSION_TTL_SECONDS}(;|$)`));
  assert.match(header, /Path=\/panel/);
  assert.match(header, /HttpOnly/);
  assert.match(header, /Secure/);
  assert.match(header, /SameSite=Lax/);

  const fresh = tokenFromCookie(header);
  assert.notEqual(fresh, token);
  assert.equal(Number(fresh.split('.')[1]), Math.floor(NOW / 1000) + PASSKEY_SESSION_TTL_SECONDS);
  assert.equal(await verifySessionToken(fresh, secret, { now: NOW + 29 * DAY * 1000 }), true);
  assert.equal(await verifySessionToken(fresh, secret, { now: NOW + 31 * DAY * 1000 }), false);
});

test('se renueva como mucho una vez por día', async () => {
  const secret = await deriveSessionSecret(PASSWORD);
  const reciente = await tokenWithRemaining(secret, PASSKEY_SESSION_TTL_SECONDS - 60);
  const justoAntes = await tokenWithRemaining(secret, PASSKEY_SESSION_TTL_SECONDS - SESSION_RENEW_AFTER_SECONDS + 1);
  const justoDespues = await tokenWithRemaining(secret, PASSKEY_SESSION_TTL_SECONDS - SESSION_RENEW_AFTER_SECONDS);

  assert.equal(await renewedSessionCookieHeader(requestWith(reciente), secret, { now: NOW }), '');
  assert.equal(await renewedSessionCookieHeader(requestWith(justoAntes), secret, { now: NOW }), '');
  assert.notEqual(await renewedSessionCookieHeader(requestWith(justoDespues), secret, { now: NOW }), '');
});

test('la sesión de contraseña no se renueva: sigue venciendo a las 8 horas', async () => {
  const secret = await deriveSessionSecret(PASSWORD);
  const recienAbierta = await tokenWithRemaining(secret, SESSION_TTL_SECONDS);
  const porVencer = await tokenWithRemaining(secret, 60);

  assert.equal(await renewedSessionCookieHeader(requestWith(recienAbierta), secret, { now: NOW }), '');
  assert.equal(await renewedSessionCookieHeader(requestWith(porVencer), secret, { now: NOW }), '');
});

test('sin sesión válida no se emite nada: renovar no abre el panel', async () => {
  const secret = await deriveSessionSecret(PASSWORD);
  const otroSecret = await deriveSessionSecret('otra-clave-distinta');
  const vencida = await createSessionToken(secret, { now: NOW - 40 * DAY * 1000, ttlSeconds: PASSKEY_SESSION_TTL_SECONDS });
  const deOtraClave = await tokenWithRemaining(otroSecret, 20 * DAY);
  const buena = await tokenWithRemaining(secret, 20 * DAY);
  const [version, , firma] = buena.split('.');
  const estirada = `${version}.${Math.floor(NOW / 1000) + 25 * DAY}.${firma}`;

  for (const token of ['', 'basura', vencida, deOtraClave, estirada]) {
    assert.equal(await renewedSessionCookieHeader(requestWith(token), secret, { now: NOW }), '');
  }
});

test('cambiar la contraseña cierra también las sesiones renovadas', async () => {
  const secret = await deriveSessionSecret(PASSWORD);
  const header = await renewedSessionCookieHeader(
    requestWith(await tokenWithRemaining(secret, 20 * DAY)), secret, { now: NOW },
  );
  const nuevoSecret = await deriveSessionSecret('contraseña-nueva-2027');

  assert.equal(await verifySessionToken(tokenFromCookie(header), nuevoSecret, { now: NOW }), false);
});

// ── Middleware de /panel ────────────────────────────────────────────────────

/** Sesión larga abierta hace `daysAgo` días, medida contra el reloj real. */
async function liveLongToken(daysAgo) {
  const secret = await deriveSessionSecret(PASSWORD);
  return createSessionToken(secret, {
    now: Date.now() - daysAgo * DAY * 1000,
    ttlSeconds: PASSKEY_SESSION_TTL_SECONDS,
  });
}

function contextFor(request, response, env = { PANEL_PASSWORD: PASSWORD }) {
  return { request, env, next: async () => response };
}

test('middleware: una lectura con sesión larga sale con la cookie renovada y el contenido intacto', async () => {
  const token = await liveLongToken(3);
  const original = new Response('<h1>Reposición</h1>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });

  const response = await panelMiddleware(contextFor(requestWith(token), original));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), '<h1>Reposición</h1>');
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 1);
  assert.match(cookies[0], new RegExp(`Max-Age=${PASSKEY_SESSION_TTL_SECONDS}`));
  const secret = await deriveSessionSecret(PASSWORD);
  assert.equal(await verifySessionToken(tokenFromCookie(cookies[0]), secret), true);
});

test('middleware: una redirección (encabezados inmutables) también se renueva sin romperse', async () => {
  const token = await liveLongToken(5);
  const redirect = Response.redirect('https://www.amadolibros.com/panel', 303);

  const response = await panelMiddleware(contextFor(requestWith(token), redirect));

  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), 'https://www.amadolibros.com/panel');
  assert.equal(response.headers.getSetCookie().length, 1);
});

test('middleware: "Salir" y el login conservan su propia cookie', async () => {
  const token = await liveLongToken(3);
  const logout = new Response(null, {
    status: 303,
    headers: { location: '/panel', 'Set-Cookie': clearedSessionCookieHeader() },
  });

  const response = await panelMiddleware(contextFor(requestWith(token), logout));

  assert.equal(response, logout);
  assert.deepEqual(response.headers.getSetCookie(), [clearedSessionCookieHeader()]);
});

test('middleware: las acciones (POST) no renuevan', async () => {
  const token = await liveLongToken(3);
  const original = new Response('ok');

  const response = await panelMiddleware(
    contextFor(requestWith(token, { method: 'POST', path: '/panel/ajustes' }), original),
  );

  assert.equal(response, original);
  assert.equal(response.headers.has('Set-Cookie'), false);
});

test('middleware: sin sesión, con sesión de contraseña o sin PANEL_PASSWORD, la respuesta pasa tal cual', async () => {
  const secret = await deriveSessionSecret(PASSWORD);
  const dePassword = await createSessionToken(secret);
  const larga = await liveLongToken(3);

  const casos = [
    contextFor(requestWith(''), new Response('login')),
    contextFor(requestWith('v1.9999999999.firma-falsa'), new Response('login')),
    contextFor(requestWith(dePassword), new Response('panel')),
    contextFor(requestWith(larga), new Response('no disponible', { status: 503 }), {}),
    contextFor(requestWith(larga), new Response('no disponible', { status: 503 }), { PANEL_PASSWORD: 'corta' }),
  ];

  for (const context of casos) {
    const esperado = await context.next();
    const response = await panelMiddleware(context);
    assert.equal(response, esperado);
    assert.equal(response.headers.has('Set-Cookie'), false);
  }
});

test('middleware: si la renovación falla, la respuesta de la ruta sale igual', async () => {
  const original = new Response('panel');
  const roto = {
    request: { method: 'GET', get headers() { throw new Error('encabezados rotos'); } },
    env: { PANEL_PASSWORD: PASSWORD },
    next: async () => original,
  };

  assert.equal(await panelMiddleware(roto), original);
});

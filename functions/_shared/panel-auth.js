/**
 * functions/_shared/panel-auth.js
 *
 * PANEL-BACKEND-1 — autenticación del panel interno (/panel).
 *
 * El panel muestra pedidos con datos del comprador, así que la regla de oro es
 * FALLAR CERRADO: sin PANEL_PASSWORD el panel no se sirve, nunca queda abierto
 * "porque todavía no lo configuraron".
 *
 * Una sola clave para configurar. La llave que firma las sesiones no es un
 * segundo secret a cargar a mano: se deriva de la contraseña con HMAC sobre una
 * etiqueta fija. Quien tiene la contraseña ya entra al panel, así que derivarla
 * no debilita nada, y de yapa cambiar la contraseña invalida al instante todas
 * las sesiones abiertas.
 *
 * La sesión es una cookie firmada con HMAC-SHA256 sobre el instante de
 * expiración. No guarda identidad ni datos del comprador: solo prueba que
 * alguien pasó por el login antes de esa fecha. No hay estado en D1/KV que
 * mantener ni invalidar.
 *
 * La comparación de la contraseña y de la firma es de tiempo constante: una
 * comparación con === corta en el primer byte distinto y filtra, medición a
 * medición, cuántos caracteres acertó quien está probando.
 */

const SESSION_COOKIE_NAME = 'amado_panel_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;
// Entrar con Windows Hello (panel-passkey.js) abre una sesión de 30 días: el
// equipo ya prueba quién es cada vez que se usa, y pedirlo a diario era lo que
// cansaba.
const PASSKEY_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
// La sesión larga se renueva sola mientras el panel se use, como mucho una vez
// por día (ver renewedSessionCookieHeader). Pedido de Seba el 02/12/2026: la
// corrida diaria que lee costos y "ya pedido" entra por su Chrome, y a los 30
// días la sesión vencía y la corrida se quedaba afuera.
const SESSION_RENEW_AFTER_SECONDS = 24 * 60 * 60;
const TOKEN_VERSION = 'v1';
const SESSION_KEY_LABEL = 'amado-panel-session-key-v1';

// Freno de fuerza bruta: una contraseña compartida es adivinable a fuerza de
// intentos, y el login es público. Se cuenta por IP en KV.
const LOGIN_MAX_ATTEMPTS = 8;
// Mínimo de la contraseña del panel. Baja de 12 a 8 a pedido de Seba: 12 era
// incómoda de tipear a diario y la fuerza bruta acá no es el ataque realista.
// Antes de comparar la contraseña hay que pasar Turnstile, y a los
// LOGIN_MAX_ATTEMPTS intentos fallidos la IP queda bloqueada, así que un
// atacante no puede probar en volumen. Lo que el mínimo sigue impidiendo es una
// contraseña de tres letras cargada con apuro.
const MIN_PASSWORD_LENGTH = 8;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_ATTEMPTS_PREFIX = 'panel_login_fail:';

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function resolvePanelConfig(env) {
  const password = cleanString(env?.PANEL_PASSWORD);
  // Se exige un mínimo acá para que el panel no dependa de la disciplina de
  // quien la cargue. Detrás de esta puerta hay nombres, correos, teléfonos y
  // direcciones de clientes: el mínimo protege a ellos, no al negocio.
  if (password.length < MIN_PASSWORD_LENGTH) return { ok: false };
  return { ok: true, password };
}

/**
 * Comparación de tiempo constante sobre los bytes UTF-8 de ambos valores.
 * Compara siempre la misma cantidad de posiciones, y la diferencia de longitud
 * se acumula en el mismo acumulador en vez de cortar temprano.
 */
export function timingSafeEqual(a, b) {
  const encoder = new TextEncoder();
  const left = encoder.encode(typeof a === 'string' ? a : '');
  const right = encoder.encode(typeof b === 'string' ? b : '');
  const length = Math.max(left.length, right.length, 1);
  let diff = left.length ^ right.length;
  for (let i = 0; i < length; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

function base64UrlEncode(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacSignature(secret, message, cryptoImpl = globalThis.crypto) {
  const encoder = new TextEncoder();
  const key = await cryptoImpl.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await cryptoImpl.subtle.sign('HMAC', key, encoder.encode(message));
  return base64UrlEncode(new Uint8Array(signature));
}

/**
 * Llave de firma derivada de la contraseña. La etiqueta fija separa este uso de
 * cualquier otro que la contraseña pudiera tener: lo que firma las cookies no es
 * la contraseña en sí, sino HMAC(contraseña, etiqueta).
 */
export async function deriveSessionSecret(password, { crypto: cryptoImpl = globalThis.crypto } = {}) {
  return hmacSignature(cleanString(password), SESSION_KEY_LABEL, cryptoImpl);
}

export async function createSessionToken(sessionSecret, {
  now = Date.now(),
  ttlSeconds = SESSION_TTL_SECONDS,
  crypto: cryptoImpl = globalThis.crypto,
} = {}) {
  const expiresAt = Math.floor(now / 1000) + ttlSeconds;
  const payload = `${TOKEN_VERSION}.${expiresAt}`;
  const signature = await hmacSignature(sessionSecret, payload, cryptoImpl);
  return `${payload}.${signature}`;
}

export async function verifySessionToken(token, sessionSecret, {
  now = Date.now(),
  crypto: cryptoImpl = globalThis.crypto,
} = {}) {
  const raw = cleanString(token);
  if (!raw) return false;

  const parts = raw.split('.');
  if (parts.length !== 3) return false;

  const [version, expiresAtRaw, signature] = parts;
  if (version !== TOKEN_VERSION) return false;
  if (!/^\d{1,15}$/.test(expiresAtRaw)) return false;

  // La firma se valida SIEMPRE, incluso con el token vencido: así un token
  // expirado y uno falsificado cuestan lo mismo en tiempo de respuesta.
  const expected = await hmacSignature(sessionSecret, `${version}.${expiresAtRaw}`, cryptoImpl);
  const signatureValid = timingSafeEqual(signature, expected);
  const notExpired = Number(expiresAtRaw) > Math.floor(now / 1000);
  return signatureValid && notExpired;
}

export function parseCookies(cookieHeader) {
  const jar = new Map();
  for (const chunk of cleanString(cookieHeader).split(';')) {
    const separator = chunk.indexOf('=');
    if (separator < 1) continue;
    const name = chunk.slice(0, separator).trim();
    const value = chunk.slice(separator + 1).trim();
    if (name && !jar.has(name)) jar.set(name, value);
  }
  return jar;
}

// SameSite=Lax y no Strict: con Strict el navegador no manda la cookie cuando se
// llega desde un link de otro sitio (el correo diario, WhatsApp), y el panel
// pedía entrar de nuevo aunque la sesión estuviera abierta. Lax la manda en esa
// navegación (un GET de primer nivel) y la sigue negando en un POST desde otro
// sitio, que es lo que protege las acciones del panel.
export function sessionCookieHeader(token, { ttlSeconds = SESSION_TTL_SECONDS } = {}) {
  return [
    `${SESSION_COOKIE_NAME}=${token}`,
    'Path=/panel',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${ttlSeconds}`,
  ].join('; ');
}

export function clearedSessionCookieHeader() {
  return [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/panel',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    'Max-Age=0',
  ].join('; ');
}

export function sessionTokenFromRequest(request) {
  return parseCookies(request?.headers?.get?.('cookie')).get(SESSION_COOKIE_NAME) || '';
}

/**
 * ¿Es la sesión corta, la de contraseña? Sirve sólo para ofrecer registrar el
 * equipo; no decide quién entra. Mismo criterio que la renovación: lo que tiene
 * más vida que SESSION_TTL_SECONDS nació de la huella o el PIN.
 */
export function isShortSession(request, { now = Date.now() } = {}) {
  const expiresAt = Number(sessionTokenFromRequest(request).split('.')[1]);
  return Number.isFinite(expiresAt) && expiresAt - Math.floor(now / 1000) <= SESSION_TTL_SECONDS;
}

export async function hasValidSession(request, sessionSecret, options = {}) {
  return verifySessionToken(sessionTokenFromRequest(request), sessionSecret, options);
}

/**
 * Renovación de la sesión larga. Devuelve el encabezado Set-Cookie con una
 * sesión nueva de 30 días, o '' si no corresponde renovar.
 *
 * Solo se renueva una sesión que YA es válida: esto no abre ninguna puerta, la
 * primera entrada sigue siendo con Windows Hello o con la contraseña.
 *
 * Solo se renueva la sesión larga (Windows Hello). El token no guarda con qué
 * se entró, pero no hace falta: a una sesión de contraseña le quedan como
 * mucho SESSION_TTL_SECONDS, así que todo lo que tenga más vida que eso nació
 * de Windows Hello. La sesión de contraseña sigue venciendo a las 8 horas.
 *
 * Como mucho una vez por día: si a la sesión todavía le queda casi todo el
 * plazo, se deja como está en vez de emitir una cookie en cada pedido.
 *
 * Cambiar PANEL_PASSWORD sigue cerrando todas las sesiones al instante, las
 * renovadas incluidas: la llave que las firma se deriva de la contraseña.
 */
export async function renewedSessionCookieHeader(request, sessionSecret, {
  now = Date.now(),
  crypto: cryptoImpl = globalThis.crypto,
} = {}) {
  const token = sessionTokenFromRequest(request);
  if (!(await verifySessionToken(token, sessionSecret, { now, crypto: cryptoImpl }))) return '';

  const expiresAt = Number(token.split('.')[1]);
  const remaining = expiresAt - Math.floor(now / 1000);
  if (remaining <= SESSION_TTL_SECONDS) return '';
  if (remaining > PASSKEY_SESSION_TTL_SECONDS - SESSION_RENEW_AFTER_SECONDS) return '';

  const ttlSeconds = PASSKEY_SESSION_TTL_SECONDS;
  const fresh = await createSessionToken(sessionSecret, { now, ttlSeconds, crypto: cryptoImpl });
  return sessionCookieHeader(fresh, { ttlSeconds });
}

/**
 * El límite de intentos es defensa en profundidad, no el control de acceso: si
 * KV no responde se deja pasar el intento (la contraseña sigue siendo
 * obligatoria) en vez de dejar afuera al dueño por una falla de KV.
 */
export async function loginAttemptsExceeded(kv, ip) {
  const key = LOGIN_ATTEMPTS_PREFIX + cleanString(ip);
  if (!kv || typeof kv.get !== 'function' || !cleanString(ip)) return false;
  try {
    const current = Number(await kv.get(key));
    return Number.isFinite(current) && current >= LOGIN_MAX_ATTEMPTS;
  } catch {
    return false;
  }
}

export async function recordFailedLogin(kv, ip) {
  const key = LOGIN_ATTEMPTS_PREFIX + cleanString(ip);
  if (!kv || typeof kv.put !== 'function' || !cleanString(ip)) return;
  try {
    const current = Number(await kv.get(key));
    const next = (Number.isFinite(current) ? current : 0) + 1;
    await kv.put(key, String(next), { expirationTtl: LOGIN_WINDOW_SECONDS });
  } catch {
    // Un fallo de KV no puede romper el login ni filtrar nada al cliente.
  }
}

export async function clearFailedLogins(kv, ip) {
  const key = LOGIN_ATTEMPTS_PREFIX + cleanString(ip);
  if (!kv || typeof kv.delete !== 'function' || !cleanString(ip)) return;
  try {
    await kv.delete(key);
  } catch {
    // Idem: no puede romper un login que ya fue correcto.
  }
}

export const PANEL_AUTH_CONSTANTS = Object.freeze({
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  PASSKEY_SESSION_TTL_SECONDS,
  SESSION_RENEW_AFTER_SECONDS,
  LOGIN_MAX_ATTEMPTS,
  MIN_PASSWORD_LENGTH,
  LOGIN_WINDOW_SECONDS,
});

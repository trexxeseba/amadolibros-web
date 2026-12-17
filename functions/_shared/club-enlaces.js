/**
 * Club Amado — enlaces de un solo uso para entrar a "Mi cuenta".
 *   mail:      lo pide el cliente con su correo. Vale 30 minutos.
 *   whatsapp:  lo genera Gaby en el panel para un celular. Vale 7 días.
 * Sólo se guarda el SHA-256 del token. Abrirlo dos veces no sirve.
 */
import { generarSecreto, hashSecreto, pareceSecreto } from '../api/_cuenta_logic.js';

export const VIGENCIA_ENLACE_MIN = Object.freeze({ mail: 30, whatsapp: 7 * 24 * 60 });
/** Límites contra abuso del formulario de correo (y del cupo diario de mails). */
export const LIMITES_MAIL = Object.freeze({ porCorreoHora: 3, porIpHora: 10, totalDia: 80 });

export async function crearEnlace(db, { tipo, valor, ipHash = null, creadoPor = null, now = new Date() }) {
  const token = generarSecreto();
  const expira = new Date(now.getTime() + VIGENCIA_ENLACE_MIN[tipo] * 60_000);
  await db.prepare('INSERT INTO club_enlaces (token_hash, tipo, valor, ip_hash, creado_por, creado_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(await hashSecreto(token), tipo, valor, ipHash, creadoPor, now.toISOString(), expira.toISOString()).run();
  return token;
}

/** Marca el enlace como usado y devuelve { tipo, valor }, o null si no sirve. */
export async function consumirEnlace(db, token, now = new Date()) {
  if (!pareceSecreto(token)) return null;
  const hash = await hashSecreto(token);
  const at = now.toISOString();
  const res = await db.prepare('UPDATE club_enlaces SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
    .bind(at, hash, at).run();
  if (!(Number(res?.meta?.changes) > 0)) return null;
  return db.prepare('SELECT tipo, valor FROM club_enlaces WHERE token_hash = ?').bind(hash).first();
}

// Sin 0/O, 1/I/L: el código se lee en un correo y se escribe a mano.
const LETRAS_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LARGO_CODIGO = 8;

/** 'abcd-2345' → 'ABCD2345', o null si no tiene forma de código. */
export function normalizarCodigo(valor) {
  const c = String(valor ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === LARGO_CODIGO && [...c].every(l => LETRAS_CODIGO.includes(l)) ? c : null;
}

function generarCodigo() {
  let codigo = '';
  while (codigo.length < LARGO_CODIGO) {
    const [b] = crypto.getRandomValues(new Uint8Array(1));
    // Se descartan los bytes que harían salir más seguido a algunas letras.
    if (b < LETRAS_CODIGO.length * 8) codigo += LETRAS_CODIGO[b % LETRAS_CODIGO.length];
  }
  return codigo;
}

const hashCodigo = (miembroId, email, codigo) => hashSecreto(`correo|${miembroId}|${email}|${codigo}`);

/**
 * Código para sumar un correo a una cuenta ya abierta. Vale 30 minutos, una vez,
 * y sirve en esa cuenta y ninguna otra: se escribe donde se pidió. Así funciona aunque el
 * correo se lea en otra app, y abrir un mail ajeno nunca une dos cuentas.
 * Cuenta para los mismos límites de correo que el enlace de ingreso.
 */
export async function crearCodigoCorreo(db, { miembroId, email, ipHash = null, now = new Date() }) {
  const codigo = generarCodigo();
  const expira = new Date(now.getTime() + VIGENCIA_ENLACE_MIN.mail * 60_000);
  await db.prepare('INSERT INTO club_enlaces (token_hash, tipo, valor, ip_hash, creado_por, creado_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(await hashCodigo(miembroId, email, codigo), 'mail', email, ipHash, 'mi-cuenta', now.toISOString(), expira.toISOString()).run();
  return codigo;
}

/** true si el código era de esa cuenta y ese correo; queda usado. */
export async function consumirCodigoCorreo(db, { miembroId, email, codigo, now = new Date() }) {
  const limpio = normalizarCodigo(codigo);
  if (!limpio) return false;
  const at = now.toISOString();
  const res = await db.prepare('UPDATE club_enlaces SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
    .bind(at, await hashCodigo(miembroId, email, limpio), at).run();
  return Number(res?.meta?.changes) > 0;
}

/** '' si se puede mandar otro mail, o el motivo. */
export async function limiteMail(db, { email, ipHash, now = new Date() }) {
  const haceUnaHora = new Date(now.getTime() - 3_600_000).toISOString();
  const haceUnDia = new Date(now.getTime() - 86_400_000).toISOString();
  const q = (sql, ...args) => db.prepare(sql).bind(...args).first().then(f => Number(f?.n) || 0);
  if (await q("SELECT COUNT(*) n FROM club_enlaces WHERE tipo = 'mail' AND valor = ? AND creado_at > ?", email, haceUnaHora) >= LIMITES_MAIL.porCorreoHora) return 'correo';
  if (ipHash && await q("SELECT COUNT(*) n FROM club_enlaces WHERE tipo = 'mail' AND ip_hash = ? AND creado_at > ?", ipHash, haceUnaHora) >= LIMITES_MAIL.porIpHora) return 'ip';
  if (await q("SELECT COUNT(*) n FROM club_enlaces WHERE tipo = 'mail' AND creado_at > ?", haceUnDia) >= LIMITES_MAIL.totalDia) return 'dia';
  return '';
}

export async function hashIp(ip, dia) {
  return hashSecreto(`club|${ip || ''}|${dia}`);
}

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

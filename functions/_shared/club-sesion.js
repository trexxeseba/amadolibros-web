/**
 * Club Amado — quién es la persona que mira "Mi cuenta".
 *
 * Se reconoce por cualquiera de estas dos sesiones:
 *   - la del club (__Host-al_club), que se abre con un enlace de un solo uso
 *     que llegó al correo o al WhatsApp de la persona;
 *   - la cuenta de Google que ya existía en el carrito (__Host-al_cuenta).
 * Si están las dos y son fichas distintas, son la misma persona (demostró
 * tener ese correo y ese celular): se unen.
 */
import {
  COOKIE_SESION, construirCookie, cookieDeBorrado, estaVencido, generarSecreto, hashSecreto, leerCookie,
} from '../api/_cuenta_logic.js';
import { normalizarEmail } from './club-logic.js';
import { asegurarMiembro, fusionarMiembros, miembroVigente } from './club-db.js';

export const COOKIE_CLUB = '__Host-al_club';
export const SESION_CLUB_DIAS = 60;

async function sesionClub(request, db, now) {
  const secreto = leerCookie(request.headers.get('Cookie'), COOKIE_CLUB);
  if (!secreto) return null;
  const fila = await db.prepare('SELECT miembro_id, via, expires_at, revoked_at FROM club_sesiones WHERE session_hash = ?')
    .bind(await hashSecreto(secreto)).first();
  if (!fila || fila.revoked_at || estaVencido(fila.expires_at, now)) return null;
  const miembroId = await miembroVigente(db, fila.miembro_id);
  return miembroId ? { miembroId, via: fila.via } : null;
}

async function emailDeGoogle(request, db, now) {
  const secreto = leerCookie(request.headers.get('Cookie'), COOKIE_SESION);
  if (!secreto) return null;
  const fila = await db.prepare(
    'SELECT s.expires_at, s.revoked_at, i.email FROM account_sessions s JOIN account_identities i ON i.id = s.identity_id WHERE s.session_hash = ?',
  ).bind(await hashSecreto(secreto)).first();
  if (!fila || fila.revoked_at || estaVencido(fila.expires_at, now)) return null;
  return normalizarEmail(fila.email);
}

/** { miembroId, via } o null. Entrar con Google cuenta como registro (bienvenida). */
export async function resolverMiembro(request, db, now = new Date()) {
  const club = await sesionClub(request, db, now);
  const email = await emailDeGoogle(request, db, now);
  if (!email) return club;
  const { id: deGoogle } = await asegurarMiembro(db, { tipo: 'email', valor: email, origen: 'registro', verificada: true, now });
  if (club && club.miembroId !== deGoogle) {
    await fusionarMiembros(db, { deId: club.miembroId, aId: deGoogle });
  }
  return { miembroId: deGoogle, via: 'google' };
}

/** Abre la sesión del club y devuelve el Set-Cookie. */
export async function abrirSesionClub(db, { miembroId, via, now = new Date() }) {
  const secreto = generarSecreto();
  const expira = new Date(now.getTime() + SESION_CLUB_DIAS * 86_400_000);
  await db.prepare('INSERT INTO club_sesiones (session_hash, miembro_id, via, creado_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await hashSecreto(secreto), miembroId, via, now.toISOString(), expira.toISOString()).run();
  return construirCookie(COOKIE_CLUB, secreto, { maxAgeSegundos: SESION_CLUB_DIAS * 86_400 });
}

export async function cerrarSesionClub(request, db, now = new Date()) {
  const secreto = leerCookie(request.headers.get('Cookie'), COOKIE_CLUB);
  if (secreto) {
    await db.prepare('UPDATE club_sesiones SET revoked_at = ? WHERE session_hash = ? AND revoked_at IS NULL')
      .bind(now.toISOString(), await hashSecreto(secreto)).run();
  }
  return cookieDeBorrado(COOKIE_CLUB);
}

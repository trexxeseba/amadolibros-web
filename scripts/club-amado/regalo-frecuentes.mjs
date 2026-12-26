#!/usr/bin/env node
// Club Amado — regalo único a clientes frecuentes (GitHub Actions, sin IA).
//
// Lee la lista de la campaña de la variable CLUB_REGALO_JSON (secreto del
// repositorio: las listas de personas no se guardan en el código) y suma a cada persona su regalo en amaditos: 8 % de lo gastado,
// mínimo 100, tope 1000. Las filas con `retener: true` no se tocan hasta que
// el equipo las confirme (sin teléfono, o posible persona repetida).
//
// Es idempotente: la clave de la campaña va en cada movimiento, así que
// correrla dos veces no regala dos veces. La persona que todavía no estaba en
// el club entra con sus 100 de bienvenida, como cualquier otra.
//
// Variables: CLUB_REGALO_JSON, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, CLUB_D1_DATABASE_ID
// (por defecto, producción), CLUB_DRY_RUN=1 para mirar sin escribir.
import { appendFileSync } from 'node:fs';
import { normalizarTelefono, regaloFrecuente } from '../../functions/_shared/club-logic.js';
import { acreditarRegalo, asegurarMiembro, miembroPorLlave } from '../../functions/_shared/club-db.js';
import { d1Rest } from './nocturno.mjs';

const D1_PRODUCCION = '6dc8dc3a-2d4f-4045-b428-14323c7b0bcd';

export async function correrRegalo({ db, datos, dryRun = false, now = new Date(), log = console.log }) {
  const resumen = { acreditados: 0, amaditos: 0, ya_tenian: 0, retenidos: [], nuevos_en_el_club: 0, invalidos: [] };
  for (const p of datos.personas) {
    if (p.retener) { resumen.retenidos.push(p.nombre); continue; }
    const tel = normalizarTelefono(p.telefono);
    // El monto sale de la regla, no de lo escrito en el archivo: si no coinciden, se frena.
    if (!tel || regaloFrecuente(p.gastado_uyu) !== p.regalo) { resumen.invalidos.push(p.nombre); continue; }
    const existente = await miembroPorLlave(db, 'tel', tel);
    if (dryRun) {
      if (!existente) resumen.nuevos_en_el_club++;
      resumen.acreditados++;
      resumen.amaditos += p.regalo;
      continue;
    }
    const { id, nuevo } = await asegurarMiembro(db, { tipo: 'tel', valor: tel, origen: 'panel', nombre: p.nombre, now });
    if (nuevo) resumen.nuevos_en_el_club++;
    const sumados = await acreditarRegalo(db, { miembroId: id, monto: p.regalo, clave: datos.campana, detalle: datos.detalle, creadoPor: 'regalo-frecuentes', now });
    if (sumados > 0) { resumen.acreditados++; resumen.amaditos += sumados; } else resumen.ya_tenian++;
  }
  log(JSON.stringify({ ...resumen, retenidos: resumen.retenidos.length, invalidos: resumen.invalidos.length }));
  return resumen;
}

async function main() {
  const env = process.env;
  const faltan = ['CLUB_REGALO_JSON', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'].filter(k => !env[k]);
  if (faltan.length) throw new Error(`Faltan variables: ${faltan.join(', ')}`);
  const dryRun = env.CLUB_DRY_RUN === '1';
  const db = d1Rest({ accountId: env.CLOUDFLARE_ACCOUNT_ID, token: env.CLOUDFLARE_API_TOKEN, databaseId: env.CLUB_D1_DATABASE_ID || D1_PRODUCCION });
  const datos = JSON.parse(env.CLUB_REGALO_JSON);
  const r = await correrRegalo({ db, datos, dryRun });
  const texto = [
    `## Club Amado — regalo a clientes frecuentes${dryRun ? ' (sin escribir)' : ''}`,
    '',
    `- Personas con regalo: ${r.acreditados} (${r.amaditos} amaditos)`,
    `- Ya lo habían recibido: ${r.ya_tenian}`,
    `- Entran nuevas al club (con 100 de bienvenida): ${r.nuevos_en_el_club}`,
    `- Retenidas hasta confirmar: ${r.retenidos.length}`,
    `- Con datos inválidos (no se tocaron): ${r.invalidos.length}`,
  ].join('\n');
  console.log(texto);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, texto + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}

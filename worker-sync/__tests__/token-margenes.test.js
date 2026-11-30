// El Worker renueva el token de ML de Amado Libros en D1 cuando falta menos de REFRESH_MARGIN_MS;
// los lectores de GitHub (poda, Precio Ganador) lo aceptan sólo si le quedan más de MARGEN_MS.
// Si el Worker renovara más tarde de lo que exige el lector (más el tick de 5 min del cron), queda
// un hueco cada 6 h sin token aceptable: pasó el 29 y 30/11/2026 con la auditoría de la poda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REFRESH_MARGIN_MS } from '../meli-auth.js';
import { MARGEN_MS } from '../../precio-ganador/src/token.mjs';

const TICK_CRON_MS = 5 * 60 * 1000;

test('el Worker renueva antes de que el token deje de servirle a los lectores de GitHub', () => {
  assert.ok(REFRESH_MARGIN_MS >= MARGEN_MS + TICK_CRON_MS + 60_000,
    `REFRESH_MARGIN_MS (${REFRESH_MARGIN_MS}) tiene que superar MARGEN_MS (${MARGEN_MS}) + el tick de 5 min`);
});

test('el cron de 5 minutos pide el token aunque las ventas estén en espera', () => {
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
  const bloque = src.slice(src.indexOf("event?.cron === '*/5 * * * *'"));
  const hasta = bloque.indexOf('return;');
  assert.match(bloque.slice(0, hasta), /getAccessToken\(env\)/);
});

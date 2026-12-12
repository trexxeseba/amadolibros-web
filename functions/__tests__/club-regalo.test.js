import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizarTelefono, regaloFrecuente } from '../_shared/club-logic.js';
import { estadoMiembro, miembroPorLlave } from '../_shared/club-db.js';
import { correrRegalo } from '../../scripts/club-amado/regalo-frecuentes.mjs';
import { clubD1 } from './helpers/club-d1.js';

const NOW = new Date('2026-12-15T09:30:00.000Z');
const quieto = () => {};

test('el regalo es 8 % de lo gastado, entre 100 y 1000, de a 50', () => {
  assert.equal(regaloFrecuente(7000), 550);
  assert.equal(regaloFrecuente(3820), 300);
  assert.equal(regaloFrecuente(47300), 1000);
  assert.equal(regaloFrecuente(1000), 100);
  assert.equal(regaloFrecuente(1700), 150);
  assert.equal(regaloFrecuente(0), 100);
  assert.equal(regaloFrecuente(null), 100);
  assert.equal(regaloFrecuente(24707620), 1000);
});

test('el archivo de la campaña es coherente con la regla', () => {
  const datos = JSON.parse(readFileSync('data/club-regalo-frecuentes-2026-12.json', 'utf8'));
  assert.equal(datos.personas.length, 46);
  const telefonos = new Set();
  for (const p of datos.personas) {
    assert.equal(p.regalo, regaloFrecuente(p.gastado_uyu), p.nombre);
    if (p.retener) continue;
    const tel = normalizarTelefono(p.telefono);
    assert.ok(tel, `${p.nombre} necesita un celular válido`);
    assert.ok(!telefonos.has(tel), `${p.nombre}: celular repetido`);
    telefonos.add(tel);
  }
  const activos = datos.personas.filter(p => !p.retener);
  assert.equal(activos.reduce((s, p) => s + p.regalo, 0), 19450);
});

test('el regalo se suma una sola vez, con bienvenida a quien aún no estaba, y no toca a los retenidos', async () => {
  const db = clubD1();
  const datos = {
    campana: 'prueba', detalle: 'Regalo de prueba',
    personas: [
      { nombre: 'Ana', telefono: '099123456', gastado_uyu: 7000, regalo: 550 },
      { nombre: 'Beto', telefono: '098111222', gastado_uyu: 0, regalo: 100 },
      { nombre: 'Retenida', telefono: '091000111', gastado_uyu: 4000, regalo: 300, retener: true },
      { nombre: 'Mal monto', telefono: '092000222', gastado_uyu: 4000, regalo: 900 },
    ],
  };
  const r1 = await correrRegalo({ db, datos, now: NOW, log: quieto });
  const r2 = await correrRegalo({ db, datos, now: NOW, log: quieto });
  assert.deepEqual([r1.acreditados, r1.amaditos, r1.nuevos_en_el_club], [2, 650, 2]);
  assert.deepEqual(r1.retenidos, ['Retenida']);
  assert.deepEqual(r1.invalidos, ['Mal monto']);
  assert.deepEqual([r2.acreditados, r2.ya_tenian], [0, 2]);
  const ana = await estadoMiembro(db, await miembroPorLlave(db, 'tel', '099123456'), NOW);
  assert.equal(ana.estado.saldo, 650, '100 de bienvenida + 550 de regalo');
  assert.equal(await miembroPorLlave(db, 'tel', '091000111'), null);
  assert.equal(await miembroPorLlave(db, 'tel', '092000222'), null);
});

test('en prueba (sin escribir) cuenta pero no guarda nada', async () => {
  const db = clubD1();
  const datos = { campana: 'prueba', detalle: 'x', personas: [{ nombre: 'Ana', telefono: '099123456', gastado_uyu: 7000, regalo: 550 }] };
  const r = await correrRegalo({ db, datos, dryRun: true, now: NOW, log: quieto });
  assert.deepEqual([r.acreditados, r.amaditos], [1, 550]);
  assert.equal(await miembroPorLlave(db, 'tel', '099123456'), null);
});

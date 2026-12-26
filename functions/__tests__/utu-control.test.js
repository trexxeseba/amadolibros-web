import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { LOGICA as L, crearLogica } from '../_shared/utu-logica.js';
import { semillaUtu313 } from '../_shared/utu-semilla.js';
import { appCliente, paginaUtu, scriptUtu } from '../_shared/utu-app.js';
import { createUtuHandler } from '../panel/utu/[[path]].js';
import { createSessionToken, deriveSessionSecret } from '../_shared/panel-auth.js';

const HOY = '2026-12-17';
const tit = (doc, n) => doc.titulos.find(t => t.n === n);
const marcar = (doc, prov, tituloN, estado, cuantos = 99) => {
  let k = 0;
  for (const e of doc.ejemplares) if (e.tituloId === tit(doc, tituloN).id && e.prov === prov && k < cuantos) { e.estado = estado; k++; }
};

test('utu: la carga inicial da los números verificados del 17/12/2026', () => {
  const doc = semillaUtu313();
  assert.equal(L.validarDoc(doc), '');
  const { kpi, titulos } = L.analizar(doc, HOY);
  assert.equal(doc.titulos.length, 11);
  assert.equal(kpi.necesarios, 22);
  assert.deepEqual(kpi.porProv, { celesa: 16, arnoia: 4, propio: 2, casadellibro: 1, pilots: 2 });
  assert.equal(kpi.duplicados, 3);
  assert.equal(kpi.sinCobertura, 0);
  assert.equal(kpi.enUy, 2);
  assert.equal(kpi.dias, 29);
  assert.equal(doc.titulos.reduce((s, t) => s + t.ventaUYU, 0), 63500);
  const problemas = titulos.filter(x => x.a.problema).map(x => x.t.n);
  assert.deepEqual(problemas, [10, 11]);
});

test('utu: Casa del Libro — mantener 2 en Arnoia hasta que entregue, después liberar 1', () => {
  const doc = semillaUtu313();
  let a = L.analizarTitulo(doc, tit(doc, 10));
  assert.equal(a.liberar, 0);
  assert.match(a.accion, /Mantener las 2 reservas de Arnoia/);
  marcar(doc, 'casadellibro', 10, 'recibido_es');
  a = L.analizarTitulo(doc, tit(doc, 10));
  assert.equal(a.conservar, 1);
  assert.equal(a.liberar, 1);
  marcar(doc, 'casadellibro', 10, 'cancelado');
  a = L.analizarTitulo(doc, tit(doc, 10));
  assert.equal(a.exceso, 0);
  assert.equal(a.liberar, 0);
});

test('utu: Pilots Center — recibimos 0, 1 o 2 y la tabla de decisión se cumple', () => {
  for (const [recibidos, conservar, liberar] of [[0, 2, 0], [1, 1, 1], [2, 0, 2]]) {
    const doc = semillaUtu313();
    marcar(doc, 'pilots', 11, 'cancelado');
    marcar(doc, 'pilots', 11, 'recibido_es', recibidos);
    for (const e of doc.ejemplares) e.conflicto = '';
    const a = L.analizarTitulo(doc, tit(doc, 11));
    if (recibidos === 0) assert.equal(a.exceso, 0);
    else { assert.equal(a.conservar, conservar); assert.equal(a.liberar, liberar); }
    assert.equal(a.faltan, 0);
  }
});

test('utu: una cancelación que deja sin cobertura se marca en rojo', () => {
  const doc = semillaUtu313();
  marcar(doc, 'celesa', 1, 'cancel_sol', 1);
  const { alertas } = L.analizar(doc, HOY);
  assert.ok(alertas.some(x => /dejaría sin cobertura/.test(x.texto)));
  marcar(doc, 'celesa', 1, 'cancelado', 1);
  assert.equal(L.analizarTitulo(doc, tit(doc, 1)).faltan, 1);
});

test('utu: cambiar cantidades invalida la verificación y avisa si no coinciden', () => {
  const doc = semillaUtu313();
  const t = tit(doc, 2);
  t.checks = { gaby: { cuando: 'x', firma: L.firmaTitulo(doc, t) } };
  assert.equal(L.analizarTitulo(doc, t).validos.gaby, true);
  L.fijarCantidad(doc, t.id, 'celesa', 1, 'Lola', '2026-12-17T13:00:00Z');
  t.checks.lola = { cuando: 'y', firma: L.firmaTitulo(doc, t) };
  const a = L.analizarTitulo(doc, t);
  assert.equal(a.validos.gaby, false);
  assert.equal(a.validos.lola, true);
  assert.equal(a.diferencia, true);
  assert.equal(a.faltan, 1);
});

test('utu: un ejemplar que pasa por varios estados cuenta una sola vez', () => {
  const doc = semillaUtu313();
  const e = doc.ejemplares.find(x => x.prov === 'celesa');
  for (const s of ['despachado', 'recibido_es', 'transito_uy', 'recibido_uy']) L.marcaEstado(e, s, 'Lola', HOY, '');
  const { kpi } = L.analizar(doc, HOY);
  assert.equal(kpi.porProv.celesa, 16);
  assert.equal(kpi.enUy, 3);
  assert.equal(e.hist.length, 5);
});

test('utu: la lógica y la app del navegador son autocontenidas', async () => {
  // Se mandan como texto: si usaran algo de afuera, fallarían recién en el navegador.
  const logica = new Function(`return (${crearLogica.toString()})();`)();
  assert.equal(logica.analizar(semillaUtu313(), HOY).kpi.duplicados, 3);
  assert.doesNotThrow(() => new Function(`return (${appCliente.toString()});`));
  const res = paginaUtu();
  const csp = res.headers.get('content-security-policy');
  const html = await res.text();
  // El JavaScript va en un archivo aparte: Cloudflare reescribe los scripts dentro del HTML.
  assert.ok(/<script src="\/panel\/utu\/app\.js\?v=\d+" defer data-cfasync="false"><\/script>/.test(html));
  assert.ok(!/<script>|<script nonce/.test(html));
  assert.match(csp, /script-src 'self'/);
  const js = await scriptUtu().text();
  // El empaquetado de Cloudflare agrega __name(...) dentro de las funciones.
  assert.ok(js.startsWith('"use strict";var __name=function(f){return f};'));
  assert.doesNotThrow(() => new Function(js.replace(/^"use strict";/, '').replace(/\(\(function crearLogica[\s\S]*$/, '')));
  assert.ok(!/unsafe-eval|script-src[^;]*unsafe-inline/.test(csp));
});

// ── Handler con D1 en memoria ─────────────────────────────────────────────
const ORIGIN = 'https://www.amadolibros.com';
const PASS = 'clave-de-prueba-utu';
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('migrations/0029_utu_control.sql', 'utf8'));
  return { prepare(sql) { const st = db.prepare(sql); const b = (...args) => ({
    first: async () => st.get(...args) ?? null,
    all: async () => ({ results: st.all(...args) }),
    run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
  }); return { bind: b, ...b() }; } };
}
async function entorno() {
  const env = { APP_ENV: 'production', PANEL_PASSWORD: PASS, ORDERS_DB: d1() };
  const cookie = `amado_panel_session=${await createSessionToken(await deriveSessionSecret(PASS))}`;
  const h = createUtuHandler();
  const llamar = (ruta, { method = 'GET', body, sesion = true, origin = ORIGIN } = {}) => {
    const url = `${ORIGIN}/panel/utu/${ruta}`;
    const headers = { Origin: origin, ...(sesion ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) };
    const path = new URL(url).pathname.replace('/panel/utu/', '').split('/').filter(Boolean);
    return h({ request: new Request(url, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, params: { path } });
  };
  return { env, llamar };
}

test('utu: sin sesión no se ve nada', async () => {
  const { llamar } = await entorno();
  assert.equal((await llamar('api/estado', { sesion: false })).status, 401);
  assert.equal((await llamar('', { sesion: false })).status, 303);
});

test('utu: guarda, rechaza la versión vieja y deshace', async () => {
  const { llamar } = await entorno();
  const ini = await (await llamar('api/estado')).json();
  assert.equal(ini.version, 1);
  assert.equal(ini.doc.titulos.length, 11);

  const doc = structuredClone(ini.doc);
  doc.titulos[0].responsable = 'lola';
  const ok = await llamar('api/cambio?id=oc-cd-2026-0313', { method: 'POST', body: { version: 1, doc, descripcion: 'Responsable', quien: 'gaby' } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).version, 2);

  const viejo = await llamar('api/cambio', { method: 'POST', body: { version: 1, doc: ini.doc, descripcion: 'Otro', quien: 'lola' } });
  assert.equal(viejo.status, 409);
  assert.equal((await viejo.json()).doc.titulos[0].responsable, 'lola');

  assert.equal((await llamar('api/cambio', { method: 'POST', body: { version: 2, doc, quien: 'pepe' } })).status, 400);
  assert.equal((await llamar('api/cambio', { method: 'POST', body: { version: 2, doc, quien: 'gaby' }, origin: 'https://otro.com' })).status, 403);

  const hist = await (await llamar('api/historial')).json();
  assert.equal(hist.cambios.length, 1);
  assert.equal(hist.cambios[0].quien, 'Gaby');
  const des = await llamar('api/deshacer', { method: 'POST', body: { historialId: hist.cambios[0].id, quien: 'seba' } });
  assert.equal(des.status, 200);
  const despues = await des.json();
  assert.equal(despues.version, 3);
  assert.equal(despues.doc.titulos[0].responsable, '');
});

test('utu: crea una adjudicación nueva vacía', async () => {
  const { llamar } = await entorno();
  const r = await llamar('api/nueva', { method: 'POST', body: { quien: 'seba', nombre: 'UTU 420', ordenCompra: 'OC-CD-2027-0420' } });
  assert.equal(r.status, 200);
  const { id } = await r.json();
  assert.equal(id, 'oc-cd-2027-0420');
  const e = await (await llamar(`api/estado?id=${id}`)).json();
  assert.equal(e.doc.titulos.length, 0);
  assert.equal((await llamar('api/nueva', { method: 'POST', body: { quien: 'seba', nombre: 'UTU 420', ordenCompra: 'OC-CD-2027-0420' } })).status, 409);
});

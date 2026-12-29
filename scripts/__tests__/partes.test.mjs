import test from 'node:test';
import assert from 'node:assert/strict';
import { ultimoJson, jsonDespuesDe, cliente } from '../partes/github.mjs';
import { armar, leer, leerCorridas } from '../partes/vintage-parte.mjs';
import { evaluar } from '../partes/precio-ganador-control.mjs';

const AHORA = Date.parse('2026-11-18T14:00:00Z');
const VIGIA_OK = { ok: true, vigia_pi: { baseline: false, nuevas_pi: 0, denuncias_abiertas: 0, freno: null }, senales: { avisos_nuevos: 0, avisos_pi: 0, reputacion: { day: '2026-11-18', level: '5_green', cancelaciones: 0.0062, reclamos: 0, demoras: 0.0071, ventas: 152 }, competencia: { day: '2026-11-18', total: 18, por_razon: { 'listed|non_trusted_seller': 18 } } } };
const REGISTRO_VIGIA = `2026-11-18T13:30:33.0591813Z ##[endgroup]\n2026-11-18T13:33:44.6153353Z ${JSON.stringify(VIGIA_OK)}\n2026-11-18T13:33:44.6344051Z Post job cleanup.`;
const corrida = (conclusion, updated_at = '2026-11-18T13:33:46Z') => ({ id: 1, conclusion, updated_at, html_url: 'https://github.com/x/y/actions/runs/1' });
const nubeOk = { corridas: Array.from({ length: 6 }, () => corrida('success')), ultimaOk: corrida('success'), reporte: { estado: 'publicado', freno: { altas_hoy: 120, tope_diario: 300, tanda: 30 }, publicacion: { altas_de_esta_corrida: 30, publicados_total: 29244 } } };

test('el registro se lee quitando la hora de adelante', () => {
  assert.deepEqual(ultimoJson(REGISTRO_VIGIA, '{"ok":'), VIGIA_OK);
  assert.equal(ultimoJson('2026-11-18T13:33:44.6Z {"ok":tru', '{"ok":'), null);
  assert.deepEqual(jsonDespuesDe('2026-11-18T12:40:30.1Z === REPORTE ===\n2026-11-18T12:40:30.2Z {"estado":"publicado"}\n', '=== REPORTE ==='), { estado: 'publicado' });
  assert.equal(jsonDespuesDe('nada', '=== REPORTE ==='), null);
});

test('parte de Vintage normal: cuatro líneas y sin alarma', () => {
  const p = armar({ vigia: { corrida: corrida('success'), salida: VIGIA_OK }, nube: nubeOk, ahora: AHORA });
  assert.equal(p.atencion, false);
  assert.equal(p.asunto, 'todo normal');
  assert.equal(p.lineas.length, 4);
  assert.match(p.lineas[0], /120 altas hoy de 300/);
  assert.match(p.lineas[1], /freno libre/);
  assert.match(p.lineas[2], /5_green/);
  assert.match(p.lineas[3], /18 de 18 .*100 %/);
});

test('parte de Vintage avisa fuerte: freno, infracción, reputación, restricción levantada, vigía parado', () => {
  const con = cambio => armar({ vigia: { corrida: corrida('success'), salida: cambio(structuredClone(VIGIA_OK)) }, nube: nubeOk, ahora: AHORA });
  assert.match(con(v => { v.vigia_pi.freno = { motivo: 'aviso_pi' }; return v; }).asunto, /ATENCIÓN: freno puesto \(aviso_pi\)/);
  assert.match(con(v => { v.vigia_pi.nuevas_pi = 2; return v; }).texto, /2 infracciones nuevas/);
  assert.equal(con(v => { v.senales.reputacion_frena = true; return v; }).atencion, true);
  assert.match(con(v => { v.senales.competencia.por_razon = { 'listed|non_trusted_seller': 15, 'listed|ok': 3 }; return v; }).texto, /levantaron la restricción/);
  assert.equal(con(v => ({ ok: false, error: 'vigia_fallo' })).atencion, true);
  const parado = armar({ vigia: { corrida: corrida('success', '2026-11-18T09:00:00Z'), salida: VIGIA_OK }, nube: nubeOk, ahora: AHORA });
  assert.match(parado.texto, /el vigía no corre desde/);
  const fallas = armar({ vigia: { corrida: corrida('success'), salida: VIGIA_OK }, nube: { ...nubeOk, corridas: [corrida('failure'), ...nubeOk.corridas.slice(1)] }, ahora: AHORA });
  assert.match(fallas.texto, /falló en 1 de las últimas 6/);
});

test('leer usa sólo GET y nunca manda el token fuera de la cabecera', async () => {
  const pedidos = [];
  const fetcher = async (url, opciones) => {
    pedidos.push({ url, metodo: opciones.method ?? 'GET' });
    if (/jobs\/7\/logs/.test(url)) return { ok: true, text: async () => REGISTRO_VIGIA };
    if (/\/jobs/.test(url)) return { ok: true, json: async () => ({ jobs: [{ id: 7 }] }) };
    return { ok: true, json: async () => ({ workflow_runs: [corrida('success')] }) };
  };
  const leido = await leer({ gh: cliente({ token: 'secreto-de-prueba', fetcher }), repo: 'x/y' });
  assert.deepEqual(leido.vigia.salida, VIGIA_OK);
  assert.ok(pedidos.every(p => p.metodo === 'GET' && !p.url.includes('secreto-de-prueba')));
});

const resumen = (extra = {}) => ({ contadores: { fecha: '2026-11-18T12:02:53Z', modo: 'real', activas: 6859, bajadas: 0, ajustadas: 2, subidas: 3, restauradas: 2, verificadas: 7, no_verificadas: 0, errores: 0, ganador_inmediato: 0, ...extra } });

test('control de Precio Ganador: todo bien no pide mail', () => {
  const r = evaluar({ corridas: [corrida('success'), corrida('success'), corrida('success')], vigia: corrida('success'), resumenes: { libros: resumen(), vintage: resumen() }, ahora: AHORA });
  assert.deepEqual(r.atencion, []);
  assert.match(r.texto, /^Todo bien\./);
  assert.match(r.texto, /libros .*ajustadas 2, subidas 3/);
});

test('control de Precio Ganador: marca corridas fallidas, errores, resumen viejo y modo', () => {
  const base = { corridas: [corrida('success')], vigia: corrida('success'), ahora: AHORA };
  assert.match(evaluar({ ...base, corridas: [corrida('failure')], resumenes: { libros: resumen(), vintage: resumen() } }).atencion[0], /terminó en failure/);
  assert.match(evaluar({ ...base, vigia: corrida('failure'), resumenes: { libros: resumen(), vintage: resumen() } }).atencion[0], /vigía/);
  assert.match(evaluar({ ...base, resumenes: { libros: resumen({ errores: 4 }), vintage: resumen() } }).atencion[0], /libros: 4 errores/);
  assert.match(evaluar({ ...base, resumenes: { libros: resumen({ no_verificadas: 1 }), vintage: resumen() } }).atencion[0], /sin verificar/);
  assert.match(evaluar({ ...base, resumenes: { libros: resumen({ fecha: '2026-11-17T12:00:00Z' }), vintage: resumen() } }).atencion[0], /el resumen de libros es del/);
  assert.match(evaluar({ ...base, resumenes: { libros: resumen({ modo: 'prueba' }), vintage: resumen() } }).atencion[0], /modo prueba/);
  assert.match(evaluar({ ...base, resumenes: { libros: resumen(), vintage: null } }).atencion[0], /no se pudo leer el resumen de vintage/);
});

// 18/12/2026 (Seba): un solo mail de Vintage a las 07:00 con las altas de ayer de todas las fuentes, los retenidos y Hermes.
test('parte de Vintage: suma las altas de ayer de todas las fuentes, lista los retenidos y conserva la fuente histórica', async () => {
  const P = await import('../partes/vintage-parte.mjs');
  const ahora = Date.parse('2026-12-19T10:00:00Z'), d = P.diaAnteriorUy(ahora);
  assert.equal(d.fecha, '18/12/2026');
  const pub = { MLU1: { item_id: 'a', ts: d.desde }, 'arnoia:1': { item_id: 'b', ts: d.desde + 1, fuente: 'celesa' }, 'arnoia:2': { item_id: 'c', ts: d.hasta - 1, fuente: 'novedades' }, 'arnoia:3': { item_id: 'd', ts: d.hasta, fuente: 'arnoia' }, 'arnoia:4': { item_id: 'e', ts: d.desde + 2, fuente: 'arnoia' }, 'arnoia:9': { ts: d.desde + 9, fuente: 'celesa' } };
  assert.deepEqual(P.contarAltasHermesDatos(pub, d), { hermes: 1, novedades: 1, celesa: 1, arnoia: 1, librerias: 0, otras: 0 });
  const hist = [{ fecha: '2026-11-23', estado: 'ofrece' }, { fecha: '2026-11-24', estado: 'error' }, { fecha: '2026-12-18', estado: 'error' }];
  assert.equal(P.estadoHermes(hist).ciegoDesde, '24/11/2026');
  const gh = { archivo: async (r, f) => JSON.stringify(f === 'historial.json' ? hist : pub) };
  const query = async sql => /pub_receipts/.test(sql) ? [{ n: 997 }] : [{ titulo: 'Libro X', editorial: 'Ed', motivo: 'ip_risk_ebook' }];
  const dia = await P.leerDia({ gh, repo: 'r', query, tope: 1000, ahora });
  const p = P.armar({ vigia: null, nube: null, dia, ahora });
  assert.match(p.texto, /Altas del 18\/12\/2026: 1001 en total\. Tope diario: 1000\./);
  assert.match(p.texto, /- SBS 997\n- Arnoia 1\n- Librerías 0\n- Celesa 1\n- Novedades 1\n- HERMES_PROMOSML 1/);
  assert.match(p.texto, /Libros retenidos por el filtro el 18\/12\/2026: 1\.\n- Libro X \| Ed \| ip_risk_ebook/);
  assert.ok(!p.fuerte.some(f => /menos del 80/.test(f)), 'con el tope cumplido no marca altas bajas');
});

test('el parte separa las librerías de otras fuentes y no atribuye sus altas a Hermes', async () => {
  const P = await import('../partes/vintage-parte.mjs');
  const ahora = Date.parse('2026-12-30T10:00:00Z'), dia = P.diaAnteriorUy(ahora);
  const registro = {
    'arnoia:1': { fuente: 'arnoia', item_id: 'A', ts: dia.desde },
    'arnoia:2': { fuente: 'librerias', item_id: 'B', ts: dia.desde },
    'arnoia:3': { fuente: 'librerias', tradicional: true, item_id: 'C', ts: dia.desde },
    'arnoia:4': { fuente: 'jerez', item_id: 'D', ts: dia.desde },
  };
  const altas = { sbs: 2, ...P.contarAltasHermesDatos(registro, dia) };
  const p = P.armar({ vigia: null, nube: null, dia: { ...dia, altas }, ahora });
  assert.match(p.texto, /6 en total\.[^\n]*\n- SBS 2\n- Arnoia 1\n- Librerías 2\n- Celesa 0\n- Novedades 0\n- Otras 1/);
  assert.doesNotMatch(p.texto, /hermes/i);
});

// 18/12/2026 (Seba): la restricción se avisa una sola vez cuando cambia, y Hermes roto una vez por semana.
test('parte de Vintage: no repite todos los días los avisos que ya dio', async () => {
  const P = await import('../partes/vintage-parte.mjs');
  const levantada = structuredClone(VIGIA_OK); levantada.senales.competencia.por_razon = { 'listed|ok': 18 };
  const base = { vigia: { corrida: corrida('success'), salida: levantada }, nube: nubeOk, ahora: AHORA };
  // Primera vez con memoria vacía: anota el estado sin gritar (ya se avisó por mail antes de tener memoria).
  let p = P.armar({ ...base, memoria: {} });
  assert.equal(p.atencion, false); assert.equal(p.memoria.restriccion, 'levantada');
  assert.match(p.texto, /Restricción: 0 de 18/);
  // Cambia de puesta a levantada: avisa una vez; al día siguiente, nada.
  p = P.armar({ ...base, memoria: { restriccion: 'puesta' } });
  assert.match(p.asunto, /levantaron la restricción/);
  assert.equal(P.armar({ ...base, memoria: p.memoria }).atencion, false);
  // Vuelve la restricción: avisa.
  p = P.armar({ vigia: { corrida: corrida('success'), salida: VIGIA_OK }, nube: nubeOk, ahora: AHORA, memoria: { restriccion: 'levantada' } });
  assert.match(p.asunto, /volvió la restricción/);
  // Sin memoria (D1 caído) se comporta como antes.
  assert.match(P.armar({ ...base }).asunto, /levantaron la restricción/);
  // 18/12/2026 (Seba, opción B): Hermes apagado; nunca es atención.
  const dia = { fecha: '17/11/2026', hermes: { fecha: '18/11/2026', ofrece: 0, sin_oferta: 0, error: 149, ciegoDesde: '24/11/2026' } };
  const h = P.armar({ ...base, dia, memoria: { restriccion: 'levantada', hermes_ciego_desde: '24/11/2026', hermes_avisado_at: 1 } });
  assert.ok(!h.fuerte.some(f => /Hermes/.test(f)));
  assert.doesNotMatch(h.texto, /hermes/i);
  assert.equal(h.memoria.hermes_ciego_desde, undefined);
  // Memoria en D1: se crea la tabla, se lee y se guarda.
  const filas = new Map();
  const query = async (sql, params = []) => { if (/^INSERT/.test(sql)) filas.set('parte', params[0]); if (/^SELECT/.test(sql)) return filas.has('parte') ? [{ valor: filas.get('parte') }] : []; return []; };
  assert.deepEqual(await P.leerMemoria(query), {});
  await P.guardarMemoria(query, h.memoria, AHORA);
  assert.deepEqual(await P.leerMemoria(query), h.memoria);
});

test('las corridas de la subida salen de D1: la que falló o murió sin terminar cuenta como falla, la que sigue en curso no', async () => {
  const H = 3600e3, t = Date.parse('2026-12-28T10:00:00Z');
  const filas = [{ id: 'c', inicio: t - H / 2, fin: null, estado: null }, { id: 'b', inicio: t - 2 * H, fin: t - H, estado: 'time_slice_done' }, { id: 'a', inicio: t - 3.5 * H, fin: null, estado: null }, { id: 'z', inicio: t - 5 * H, fin: t - 4 * H, estado: 'fallo' }];
  const r = await leerCorridas(async () => filas, t);
  assert.deepEqual(r.corridas.map(c => c.conclusion), ['success', 'failure', 'failure']);
  assert.deepEqual([r.ultimaOk.id, r.reporte.estado], ['b', 'time_slice_done']);
});

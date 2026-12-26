// Precio Ganador de Amado Vintage, en tandas cortas (Seba, 23/12/2026).
//
//   node precio-ganador/src/chico.mjs --estado DIR [--costos DIR] [--real]
//
// Revisa de a un libro, primero la lista de hasta 100 que valen la pena y después el resto, de a poco. Antes de cada
// libro mira si la subida quiere el turno (turno.mjs). Corta a los 9 minutos, a las 1.200 consultas o ante el primer
// "demasiados pedidos", guarda por dónde iba y sigue en la próxima.
//
// Las reglas de precio son las de siempre (decision.mjs y config.mjs: piso, diferencia máxima, vendedores excluidos).
// La lista agrega una condición sólo para BAJAR: que el libro tenga ventas o visitas recientes y margen suficiente.
// Subir o volver al precio original no la necesita. Sin costo conocido no se baja.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { CUENTAS, STOCK_DEMANDA_DEFAULT, fechaMontevideo } from './config.mjs';
import { fuenteTokenD1 } from './token.mjs';
import { crearCliente } from './ml.mjs';
import { detalle } from './publicaciones.mjs';
import { competencia, promocionActiva, nuevoCacheVendedores } from './competencia.mjs';
import { decidir, CAMBIA } from './decision.mjs';
import { cargarCotizadorVintage } from './costos-vintage.mjs';
import { d1Client } from '../../scripts/vintage-cloud/d1.mjs';
import * as turno from './turno.mjs';

export const LISTA_MAX = 100, VISITAS_MIN = 5, MARGEN_MIN = 18, DIAS_VISITAS = 30, SEGUIDOS_403 = 20;
const cuenta = CUENTAS.vintage;
// Compite, pero las reglas de precio no dejan bajarlo: no ocupa un lugar de la lista.
const NO_SE_GANA = new Set(['sin_tocar_umbral', 'saltear_piso', 'saltear_ganador_inmediato', 'saltear_vendedor_excluido']);
const MEMORIA = ['ganando', 'perdio_en', 'perdio_fecha', 'compartida_fecha'];

// mem: { lista: [ids], pos_lista, lista_dia, fase, cursor, afuera: {id: motivo} }
// El resto se recorre por ID: primero lo ya bajado ('bajadas') y después todo lo publicado ('todas'). Los IDs salen de D1:
// pedirle la lista a Mercado Libre costaría unas 560 consultas por vuelta.
export function memoriaInicial(mem, semilla) {
  return { lista: [...(mem?.lista ?? semilla)].slice(0, LISTA_MAX), pos_lista: 0, lista_dia: null, fase: 'bajadas', cursor: '', afuera: {}, ...(mem ?? {}) };
}

// Condición para bajar. null = vale la pena; si no, el motivo por el que queda afuera.
export async function porQueNoVale({ ml, item, precio, cotizar }) {
  const c = cotizar(item);
  if (!c) return 'sin_costo_conocido';
  if (!(c.sobre_costo(precio) >= MARGEN_MIN)) return 'margen_insuficiente';
  if (Number(item.vendidos) > 0) return null;
  const v = await ml.get(`/items/${item.id}/visits/time_window?last=${DIAS_VISITAS}&unit=day`);
  return Number(v?.total_visits) >= VISITAS_MIN ? null : 'sin_ventas_ni_visitas';
}

export async function correrTanda({ ml, query, estado, guardarEstado, mem, guardarMem, cotizar, pisos = {}, real, tanda, seguir = {}, excluir = {}, reloj = Date.now, inicio = reloj(), maxMs = turno.MAX_MS, maxConsultas = turno.MAX_CONSULTAS, stockDemanda = STOCK_DEMANDA_DEFAULT, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  const t = { revisados: 0, cambios: 0, bajas: 0, subas: 0, sin_confirmar: 0, con_403: 0, errores: 0, afuera: {} };
  const cacheEntrega = new Map(), cacheVendedores = nuevoCacheVendedores();
  const excluirVendedores = new Set((cuenta.vendedoresExcluidos ?? []).map(v => v.toLowerCase()));
  const reglas = { umbral: cuenta.umbral, topePct: cuenta.topePct, umbralInclusivo: cuenta.umbralInclusivo, descuento: cuenta.descuento, pasoMinimoSubida: cuenta.pasoMinimoSubida, tocarStock: cuenta.tocarStockDemanda, stockDemanda };
  const pisoDe = id => Math.max(cuenta.minimo, Number(pisos[id]) || 0);
  let seguidos403 = 0;
  const demasiados = () => (ml.stats.porStatus[429] ?? 0) > 0;
  const hoy = fechaMontevideo(new Date(reloj()));
  if (mem.lista_dia !== hoy) { mem.lista_dia = hoy; mem.pos_lista = 0; }

  const excluida = id => { const e = excluir[id]; return e && Date.parse(e.hasta + 'T23:59:59-03:00') > reloj() ? (e.motivo ?? 'excluida a mano') : null; };
  const sacar = (id, motivo) => { t.afuera[motivo] = (t.afuera[motivo] ?? 0) + 1; const i = mem.lista.indexOf(id); if (i >= 0) { mem.lista.splice(i, 1); mem.afuera[id] = motivo; } };

  // Un cambio que quedó a medias en otra tanda se resuelve con el precio que tiene hoy la publicación.
  const resolverPendiente = (id, item) => {
    const e = estado.publicaciones[id];
    if (!e?.pendiente) return;
    const p = e.pendiente;
    if (item.price === p.precio) {
      if (p.restaurar) { delete estado.publicaciones[id]; return; }
      e.precio_aplicado = p.precio; e.fecha = p.desde; if (p.stock_original !== undefined) e.stock_original = p.stock_original;
    }
    delete e.pendiente;
    if (e.precio_aplicado === null) delete estado.publicaciones[id];
  };

  async function aplicar(item, d) {
    const id = item.id, previo = estado.publicaciones[id], ahora = new Date(reloj()).toISOString();
    const stockOriginal = previo?.stock_original !== undefined ? previo.stock_original : Number.isFinite(d.stock) ? item.available_quantity : undefined;
    const entrada = {
      titulo: String(item.title ?? '').slice(0, 80), precio_original: previo?.precio_original ?? item.price, precio_aplicado: previo?.precio_aplicado ?? null,
      fecha_primera_baja: previo?.fecha_primera_baja ?? ahora, fecha: previo?.fecha ?? ahora,
      ...(previo?.stock_original !== undefined ? { stock_original: previo.stock_original } : {}),
      ...Object.fromEntries(MEMORIA.filter(k => previo?.[k] !== undefined).map(k => [k, previo[k]])), ...(d.memoria ?? {}),
      ...(item.demanda ? { dias_demanda: item.dias_demanda } : {}),
      pendiente: { precio: d.precio, desde: ahora, restaurar: d.accion === 'restaurar', ...(stockOriginal !== undefined ? { stock_original: stockOriginal } : {}) },
    };
    // Sin el registro en D1 no se manda nada: es lo que permite recuperar el precio original si esto se corta.
    const registro = await turno.anotarCambio(query, { item: id, tanda, entrada, ahora: reloj() });
    estado.publicaciones[id] = entrada; guardarEstado();
    try { await ml.put(`/items/${id}`, { price: d.precio, ...(Number.isFinite(d.stock) ? { available_quantity: d.stock } : {}) }); } catch { /* se decide con la relectura */ }
    await sleep(2000);
    let leido = null;
    try { leido = (await detalle(ml, [id])).get(id) ?? null; } catch { /* queda pendiente para la próxima */ }
    if (!leido) { t.sin_confirmar++; return; }
    resolverPendiente(id, leido);
    const quedo = leido.price === d.precio;
    // Mercado Libre dejó otro precio: ya no es el nuestro, sale del estado (igual que en la corrida completa).
    if (!quedo && leido.price !== item.price) delete estado.publicaciones[id];
    guardarEstado();
    await turno.cerrarCambio(query, registro, quedo ? 'aplicado' : 'no_aplicado', estado.publicaciones[id]);
    if (quedo) { t.cambios++; if (d.precio < item.price) t.bajas++; else t.subas++; } else t.errores++;
  }

  async function revisar(id, deLista) {
    const item = (await detalle(ml, [id])).get(id);
    t.revisados++;
    if (!item || item.status !== 'active') { if (item && deLista) sacar(id, 'no_esta_activa'); return; }
    resolverPendiente(id, item);
    const previo = estado.publicaciones[id];
    const comp = await competencia(ml, item, { necesitaTecho: Boolean(previo), sellerId: cuenta.sellerId, soloContraDemanda: cuenta.soloContraDemanda, descuento: cuenta.descuento, cache: cacheEntrega, excluirVendedores, cacheVendedores });
    if (demasiados()) return;
    // Mercado Libre niega la lectura de a ratos (medido el 23/12: el mismo libro se lee en una corrida y en otra no).
    // El libro sigue en la lista; si niega muchos seguidos, se corta para no insistirle.
    const negado = /http_403/.test(comp.error ?? '');
    if (negado) { t.con_403++; seguidos403++; } else seguidos403 = 0;
    const base = { item, comp, previo, piso: pisoDe(id), seguir: Boolean(seguir[id]), excluida: excluida(id), ahora: reloj(), ...reglas };
    let d = decidir({ ...base, promo: false });
    if (CAMBIA.has(d.accion)) d = decidir({ ...base, promo: await promocionActiva(ml, id) });
    if (demasiados()) return;
    if (d.accion === 'liberar_editada') delete estado.publicaciones[id];
    // De la lista salen los que no compiten: gastan consultas y no cambian nada. Un error de lectura no los saca.
    if (deLista && !comp.error && !['competing', 'winning', 'sharing_first_place'].includes(comp.estado)) sacar(id, 'no_compite');
    else if (deLista && !previo && NO_SE_GANA.has(d.accion)) sacar(id, 'no_se_gana_con_las_reglas');
    if (CAMBIA.has(d.accion) && d.precio < item.price) {
      const no = await porQueNoVale({ ml, item, precio: d.precio, cotizar });
      if (demasiados()) return;
      if (no) { sacar(id, no); return; }
      if (!deLista) { if (mem.lista.length >= LISTA_MAX) { t.afuera.lista_completa = (t.afuera.lista_completa ?? 0) + 1; return; } if (real) { if (mem.pos_lista === mem.lista.length) mem.pos_lista++; mem.lista.push(id); delete mem.afuera[id]; } }
    }
    if (!CAMBIA.has(d.accion)) { if (previo && d.memoria && estado.publicaciones[id]) Object.assign(previo, d.memoria); return; }
    if (!real) { t.cambios++; if (d.precio < item.price) t.bajas++; else t.subas++; return; }
    await aplicar(item, d);
  }

  let cola = [];
  const siguiente = async () => {
    if (mem.pos_lista < mem.lista.length) return { id: mem.lista[mem.pos_lista], deLista: true };
    if (mem.fase === 'bajadas') {
      const id = Object.keys(estado.publicaciones).sort().find(x => x > mem.cursor && !mem.lista.includes(x));
      if (id) return { id };
      mem.fase = 'todas'; mem.cursor = '';
    }
    if (!cola.length) cola = (await query("SELECT item_id FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND item_id>? ORDER BY item_id LIMIT 500", [cuenta.sellerId, mem.cursor])).map(f => f.item_id);
    while (cola.length) { const id = cola.shift(); if (!mem.lista.includes(id) && !estado.publicaciones[id]) return { id }; mem.cursor = id; }
    return null;
  };

  let fin = 'terminada', tocados = 0;
  for (;;) {
    if (demasiados()) { fin = 'demasiados_pedidos'; break; }
    if (seguidos403 >= SEGUIDOS_403) { fin = 'mercado_libre_no_deja_leer'; break; }
    if (reloj() - inicio >= maxMs) { fin = 'tiempo'; break; }
    if (ml.stats.llamadas >= maxConsultas) { fin = 'consultas'; break; }
    const soltar = await turno.motivoParaSoltar(query, reloj());
    if (soltar) { fin = soltar; break; }
    const s = await siguiente();
    if (!s) { mem.fase = 'bajadas'; mem.cursor = ''; break; } // terminó la vuelta: la próxima tanda empieza otra
    try { await revisar(s.id, Boolean(s.deLista)); }
    catch (e) {
      // Sin D1 no se sabe si la subida quiere el turno: se corta.
      if (e?.fatal || /^(cloudflare|turno|faltan)/.test(e?.code ?? e?.message ?? '')) throw e;
      if (!demasiados()) t.errores++;
    }
    // El que se cortó por "demasiados pedidos" se vuelve a mirar en la próxima.
    if (!demasiados()) { if (!s.deLista) mem.cursor = s.id; else if (mem.lista[mem.pos_lista] === s.id) mem.pos_lista++; }
    if (++tocados % 20 === 0) guardarMem();
  }
  guardarMem();
  return { estado: fin, ...t };
}

async function main() {
  const args = process.argv.slice(2), opt = (n, d = null) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
  const real = args.includes('--real') && cuenta.habilitada === true, dir = opt('estado', 'state'), inicio = Date.now();
  const leer = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw Object.assign(new Error('estado_ilegible'), { fatal: true }); } };
  const escribir = (f, x) => { if (!real) return; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(x, null, 1) + '\n'); fs.renameSync(f + '.tmp', f); };
  const fEstado = path.join(dir, 'vintage.json'), fMem = path.join(dir, 'vintage-turno.json');
  // Sin estado no se corre: es donde están los precios originales.
  const estado = leer(fEstado, null);
  if (typeof estado?.publicaciones !== 'object') throw new Error('estado_corrupto');
  const mem = memoriaInicial(leer(fMem, null), leer(new URL('../lista/vintage.json', import.meta.url), []));
  const guardarEstado = () => { estado.actualizado = new Date().toISOString(); escribir(fEstado, estado); };
  const guardarMem = () => escribir(fMem, mem);

  const query = d1Client();
  await turno.esquema(query);
  // En prueba no hace falta que la subida haya terminado su día, pero el turno se cede igual.
  const no = real ? await turno.porQueNo(query, { tope: turno.topeDeSubida() }) : await turno.motivoParaSoltar(query);
  if (no) { console.log(JSON.stringify({ estado: 'no_le_toca', motivo: no })); return; }
  const tanda = `${process.env.GITHUB_RUN_ID ?? 'local-' + inicio}.${process.env.GITHUB_RUN_ATTEMPT ?? 1}`;
  if (!await turno.tomarTurno(query, tanda, inicio)) { console.log(JSON.stringify({ estado: 'no_le_toca', motivo: 'otra_tanda_en_curso' })); return; }

  // Un reintento por consulta sería insistirle a Mercado Libre: al primer 429 se corta.
  const ml = crearCliente(fuenteTokenD1(cuenta), { concurrencia: 1, intentos: 1 });
  let r = { estado: 'fallo', revisados: 0, cambios: 0 };
  try {
    const recuperados = await turno.recuperar(query, estado);
    if (recuperados) guardarEstado();
    const { cotizar } = await cargarCotizadorVintage({ costosDir: opt('costos') });
    const yo = await ml.get('/users/me');
    if (String(yo?.id) !== cuenta.sellerId) throw new Error('token_de_otra_cuenta');
    const lista = f => leer(new URL(`../${f}/vintage.json`, import.meta.url), {});
    r = await correrTanda({ ml, query, estado, guardarEstado, mem, guardarMem, cotizar, pisos: lista('pisos'), real, tanda, seguir: lista('seguir'), excluir: lista('excluir'), inicio, maxConsultas: Math.min(turno.MAX_CONSULTAS, Math.max(1, turno.MAX_CONSULTAS_DIA - await turno.consultasDeHoy(query) + turno.MAX_CONSULTAS)) });
    if (r.estado === 'demasiados_pedidos') await turno.pausar(query, Date.now() + turno.PAUSA_429_MS, 'demasiados_pedidos');
    guardarEstado();
    // Sólo conteos: el registro es público.
    console.log(JSON.stringify({ modo: real ? 'real' : 'prueba', ...r, recuperados, consultas: ml.stats.llamadas, por_status: ml.stats.porStatus, en_lista: mem.lista.length, lista_revisada: mem.pos_lista, fase: mem.fase, segundos: Math.round((Date.now() - inicio) / 1000) }));
  } finally {
    await turno.soltarTurno(query, tanda, { estado: r.estado, revisados: r.revisados, cambios: real ? r.cambios : 0, consultas: ml.stats.llamadas });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main().catch(e => { console.error('Tanda fallida:', /^[a-z0-9_]{1,80}$/.test(e?.code ?? e?.message ?? '') ? e.code ?? e.message : 'error'); process.exit(1); });

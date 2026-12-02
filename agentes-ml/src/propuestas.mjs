// Propuesta semanal del operador de Mercado Libre, Amado Libros (Seba, 2/12/2026: "operador senior", que
// proponga con números en vez de esperar reglas). SÓLO LECTURA: el cliente sólo hace GET; nada se aplica
// sin el sí de Seba.
//
//   node agentes-ml/src/propuestas.mjs --salida DIR [--fecha AAAA-MM-DD]   (por defecto, hoy en Montevideo)
//
// A. Subir precio 5 %: publicaciones sin catálogo que la revisión de la PC marcó sin competencia que entregue
//    rápido y que vendieron 2 o más en 30 días. No entran las que están en una promoción corriendo.
// B. Mercado Ads: campañas que en 30 días gastaron $500 o más y vendieron (directo + indirecto) menos de 3 veces lo gastado
//    (rinden poco), y las que vendieron 8 veces o más (candidatas a más presupuesto).
// C. Reponer: vendieron 3 o más en 30 días y les queda 1 o ninguno.
// Además, la semana: caja de los últimos 7 días contra los 7 anteriores.
// El repo es público: el log sólo dice qué pasos terminaron. El detalle va al mail y al repo privado.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTA, fechaMontevideo } from './config.mjs';
import { crearCliente } from './ml.mjs';
import { lineas, totales, sumarDias } from './parte-caja.mjs';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';

const ADV = 51659, SITE = 'MLU', H = { headers: { 'Api-Version': '2' } }, FANTASMA = '301999953', V2 = 'app_version=v2';
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? 0 : Number(v);
const lista = j => Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : [];
const pesos = n => '$' + Math.round(n).toLocaleString('es-UY');
const coma = n => String(n).replace('.', ',');
export const SUBA = 0.05, MIN_VENTAS_SUBA = 2, GASTO_MIN = 500, ROAS_BAJO = 3, ROAS_ALTO = 8, MIN_VENTAS_REPONER = 3;

// A. Candidatas a subir (función pura). cola = cola sin catálogo; ventas = Map id -> unidades 30 d;
// items = Map id -> { price, available_quantity, status }; enPromo = Set de ids con promoción corriendo.
export function candidatasSubir(cola, ventas, items, enPromo) {
  return cola.filter(p => p.estado === 'sin_competencia' && (ventas.get(p.id) ?? 0) >= MIN_VENTAS_SUBA && !enPromo.has(p.id))
    .map(p => ({ p, it: items.get(p.id) })).filter(({ it }) => it && it.status === 'active' && num(it.available_quantity) > 0)
    .map(({ p, it }) => ({ id: p.id, titulo: p.titulo, precio: num(it.price), propuesto: Math.round(num(it.price) * (1 + SUBA) / 10) * 10, ventas30: ventas.get(p.id), stock: num(it.available_quantity) }))
    .sort((a, b) => b.ventas30 - a.ventas30);
}

// B. Campañas de Ads (función pura). camps = [{ id, name, status, budget, metrics }].
export function campanasAds(camps) {
  const filas = camps.filter(c => String(c.id) !== FANTASMA && c.status === 'active')
    .map(c => ({ nombre: c.name ?? String(c.id), presupuesto: num(c.budget), gasto: Math.round(num(c.metrics?.cost)), ventas: Math.round(num(c.metrics?.total_amount) || num(c.metrics?.direct_amount) + num(c.metrics?.indirect_amount)), unidades: num(c.metrics?.units_quantity) }))
    .map(c => ({ ...c, roas: c.gasto > 0 ? Math.round(c.ventas / c.gasto * 10) / 10 : null }));
  return {
    bajo: filas.filter(c => c.gasto >= GASTO_MIN && (c.roas ?? 0) < ROAS_BAJO).sort((a, b) => b.gasto - a.gasto),
    alto: filas.filter(c => c.gasto >= GASTO_MIN && (c.roas ?? 0) >= ROAS_ALTO).sort((a, b) => b.roas - a.roas),
  };
}

// C. Reponer (función pura).
export function aReponer(ventas, items, titulos) {
  return [...ventas.entries()].filter(([id, u]) => u >= MIN_VENTAS_REPONER && items.has(id) && num(items.get(id).available_quantity) <= 1)
    .map(([id, u]) => ({ id, titulo: titulos.get(id) ?? id, ventas30: u, stock: num(items.get(id).available_quantity), dias_por_unidad: Math.round(30 / u * 10) / 10 }))
    .sort((a, b) => b.ventas30 - a.ventas30);
}

export function texto(r) {
  const l = [];
  l.push(`Propuesta semanal del operador de Mercado Libre, Amado Libros, ${r.fecha}.`, '');
  l.push('La semana');
  const v = r.semana.anterior.caja ? `${r.semana.actual.caja >= r.semana.anterior.caja ? '+' : ''}${Math.round((r.semana.actual.caja - r.semana.anterior.caja) / r.semana.anterior.caja * 100)} %` : 'sin dato para comparar';
  l.push(`- Últimos 7 días: ${r.semana.actual.unidades} libros, ${pesos(r.semana.actual.caja)} de caja estimada. Contra los 7 anteriores (${pesos(r.semana.anterior.caja)}): ${v}.`, '');

  l.push(`A. Subir 5 % el precio (${r.subir.length})`);
  if (!r.cola) l.push('- Sin la cola de la PC esta semana: no se pudo armar.');
  else if (!r.subir.length) l.push('- Ninguna esta semana: no hay publicaciones sin competencia rápida que vendan 2 o más por mes.');
  else {
    l.push('Venden sin nadie que entregue rápido al lado. Subirlas 5 % deja más caja por libro.');
    for (const x of r.subir.slice(0, 20)) l.push(`- ${x.titulo}: ${pesos(x.precio)} a ${pesos(x.propuesto)} (vendió ${x.ventas30} en 30 días, quedan ${x.stock})`);
    if (r.subir.length > 20) l.push(`- y ${r.subir.length - 20} más en el detalle.`);
    l.push('Opciones: A1 subir todas, A2 subir las 10 que más venden, A3 no subir.');
  }
  l.push('');

  l.push('B. Mercado Ads, últimos 30 días (ventas directas e indirectas)');
  if (!r.ads) l.push('- No se pudo leer Mercado Ads.');
  else {
    if (r.ads.bajo.length) {
      l.push('Rinden poco (vendieron menos de 3 veces lo gastado):');
      for (const c of r.ads.bajo) l.push(`- ${c.nombre}: gastó ${pesos(c.gasto)}, vendió ${pesos(c.ventas)} (${c.roas === null ? 'sin ventas' : `${coma(c.roas)} veces`}), presupuesto diario ${pesos(c.presupuesto)}`);
    } else l.push('- Ninguna campaña rinde poco.');
    if (r.ads.alto.length) {
      l.push('Rinden mucho (8 veces o más lo gastado):');
      for (const c of r.ads.alto) l.push(`- ${c.nombre}: gastó ${pesos(c.gasto)}, vendió ${pesos(c.ventas)} (${coma(c.roas)} veces), presupuesto diario ${pesos(c.presupuesto)}`);
    }
    if (r.ads.bajo.length || r.ads.alto.length) l.push('Opciones: B1 bajar a la mitad el presupuesto de las que rinden poco y pasarlo a las que rinden mucho, B2 bajar solo las que rinden poco, B3 dejar todo igual.');
  }
  l.push('');

  l.push(`C. Reponer (${r.reponer.length})`);
  if (!r.reponer.length) l.push('- Nada urgente: ningún libro que venda 3 o más por mes está por agotarse.');
  else {
    l.push('Venden seguido y les queda 1 o ninguno:');
    for (const x of r.reponer.slice(0, 20)) l.push(`- ${x.titulo}: vendió ${x.ventas30} en 30 días (uno cada ${coma(x.dias_por_unidad)} días), quedan ${x.stock}`);
    l.push('Opciones: C1 pasarlos por el motor de reposición con compras y competencia, C2 no reponer ahora.');
  }
  l.push('', 'Para decidir, contestale al operador en la conversación con las opciones (por ejemplo "A2, B2, C1"). Nada se aplica sin tu respuesta.');
  return l.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const salida = opt('salida') || '.';
  const fecha = opt('fecha') || fechaMontevideo(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('fecha_invalida');
  const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: 4, soloLectura: true });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== CUENTA.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });
  const S = CUENTA.sellerId;

  // Ventas de 30 días (hasta ayer) y las dos semanas.
  const ayer = sumarDias(fecha, -1), desde = sumarDias(fecha, -30);
  const pedidos = [];
  for (let off = 0; off < 10000; off += 50) {
    const r = await ml.get(`/orders/search?seller=${S}&order.date_created.from=${desde}T00:00:00.000-03:00&order.date_created.to=${ayer}T23:59:59.999-03:00&sort=date_asc&limit=50&offset=${off}`);
    pedidos.push(...lista(r));
    if (lista(r).length < 50 || off + 50 >= num(r?.paging?.total)) break;
  }
  const ls = lineas(pedidos);
  const ventas = new Map(), titulos = new Map();
  for (const l of ls) { ventas.set(l.id, (ventas.get(l.id) ?? 0) + l.unidades); titulos.set(l.id, l.titulo); }
  const semana = { actual: totales(ls.filter(l => l.fecha >= sumarDias(fecha, -7))), anterior: totales(ls.filter(l => l.fecha < sumarDias(fecha, -7) && l.fecha >= sumarDias(fecha, -14))) };
  console.log('Ventas leídas');

  // Cola sin catálogo que sube la PC (repo privado, operador/cola-sin-catalogo.json).
  let cola = null;
  if (process.env.ESTADO_TOKEN) {
    try {
      const r = await fetch('https://api.github.com/repos/trexxeseba/amadolibros-privado/contents/operador/cola-sin-catalogo.json?ref=estado%2Fdiagnostico', {
        headers: { Authorization: `Bearer ${process.env.ESTADO_TOKEN}`, Accept: 'application/vnd.github.raw', 'User-Agent': 'propuestas' }, signal: AbortSignal.timeout(20000) });
      if (r.ok) cola = JSON.parse(await r.text());
    } catch { cola = null; }
  }
  console.log(cola ? 'Cola leída' : 'Sin cola');

  // Estado de las publicaciones que importan (vendidas y candidatas de la cola), de a 20.
  const ids = [...new Set([...ventas.keys(), ...(cola ?? []).filter(p => p.estado === 'sin_competencia').map(p => p.id)])];
  const items = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    const r = await ml.sonda(`/items?ids=${ids.slice(i, i + 20).join(',')}&attributes=id,price,available_quantity,status`);
    for (const x of (r.ok ? lista(r.json) : [])) if (x?.code === 200 && x.body?.id) items.set(x.body.id, x.body);
  }
  const candidatas = cola ? cola.filter(p => p.estado === 'sin_competencia' && (ventas.get(p.id) ?? 0) >= MIN_VENTAS_SUBA).map(p => p.id) : [];
  const enPromo = new Set();
  await Promise.all(candidatas.map(async id => {
    const r = await ml.sonda(`/seller-promotions/items/${id}?${V2}`);
    if (r.ok && lista(r.json).some(e => String(e.status) === 'started')) enPromo.add(id);
  }));
  console.log('Publicaciones leídas');

  // Mercado Ads, 30 días. Ventas directas e indirectas: con las directas solas, una campaña que rinde bien parecía rendir poco (2/12/2026).
  let ads = null;
  try {
    const camps = [];
    for (let off = 0; off < 500; off += 50) {
      const r = await ml.sonda(`/advertising/${SITE}/advertisers/${ADV}/product_ads/campaigns/search?limit=50&offset=${off}&date_from=${sumarDias(fecha, -30)}&date_to=${ayer}&metrics=cost,units_quantity,direct_amount,indirect_amount,total_amount`, H);
      if (!r.ok) throw new Error(`ads_http_${r.status}`);
      camps.push(...lista(r.json));
      if (lista(r.json).length < 50) break;
    }
    ads = campanasAds(camps);
  } catch (e) { console.log('Ads sin leer:', e?.message); }

  const r = { generado: new Date().toISOString(), fecha, semana, cola: !!cola, subir: cola ? candidatasSubir(cola, ventas, items, enPromo) : [], ads, reponer: aReponer(ventas, items, titulos) };
  r.texto = texto(r);
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'propuestas.json'), JSON.stringify(r, null, 1));
  writeFileSync(join(salida, 'propuestas.txt'), r.texto);
  console.log('Propuesta armada');
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('propuestas:', e?.code ?? e?.message); process.exit(1); });

// Saca de las publicaciones activas de Amado Libros el cartel propio con el punto de retiro (Seba, 26/12/2026: "sacalos").
// ESCRIBE en Mercado Libre: sólo la lista de fotos de cada publicación. No toca precio, stock, estado, logos ni otros carteles.
//   node scripts/control-fotos/sacar.mjs <informe.json> <vistas.json> <registro.json> --cuantas 1 [--aplicar]
// Sin --aplicar no escribe nada: muestra qué haría. El registro guarda las fotos de antes y de después, para poder volver atrás.
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';

export const MOTIVO = 'cartel_con_direccion';
const CAMPOS = 'id,seller_id,status,sub_status,catalog_listing,pictures,variations,price,available_quantity';
export const idsDe = item => (item?.pictures ?? []).map(p => p.id);

// Decide con la publicación recién leída. Pura. {saltar: motivo} | {antes, sacar, quedan}
export function decidir(item, vistas, seller) {
  if (String(item?.seller_id) !== String(seller)) return {saltar: 'otra_cuenta'};
  if (item.status !== 'active') return {saltar: 'ya_no_esta_activa'};
  if (item.catalog_listing === true) return {saltar: 'ficha_de_catalogo'};
  if ((item.variations ?? []).length) return {saltar: 'tiene_variantes'};
  const antes = idsDe(item), sacar = antes.filter(f => vistas[f] === MOTIVO), quedan = antes.filter(f => vistas[f] !== MOTIVO);
  if (!sacar.length) return {saltar: 'el_cartel_ya_no_esta'};
  // Foto del libro = mirada y sin nada propio (null: no coincide con carteles ni logos; '': además se leyó el texto). Una foto nunca mirada no cuenta.
  if (!quedan.some(f => f in vistas && !vistas[f])) return {saltar: 'sin_foto_del_libro'};
  return {antes, sacar, quedan};
}

// Compara antes y después. Pura. null = quedó bien.
export function comprobar(previo, item, plan) {
  if (item.status !== 'active') return 'dejo_de_estar_activa';
  const ahora = idsDe(item);
  if (ahora.some(f => plan.sacar.includes(f))) return 'el_cartel_sigue';
  if (ahora.length !== plan.quedan.length || ahora.some((f, i) => f !== plan.quedan[i])) return 'fotos_distintas_de_lo_esperado';
  if (item.price !== previo.price) return 'cambio_el_precio';
  return null;
}

export async function correr({ml, casos, vistas, registro, seller, cuantas, aplicar, guardar = () => {}, sleep = ms => new Promise(r => setTimeout(r, ms)), log = console.log}) {
  const leer = id => ml.get(`/items/${id}?attributes=${CAMPOS}`);
  let hechas = 0, fallas = 0, corte = null;
  for (const {id} of casos) {
    if (hechas >= cuantas || corte) break;
    if (registro[id]?.estado === 'hecha') continue;
    const fecha = new Date().toISOString();
    let previo, plan;
    try { previo = await leer(id); plan = decidir(previo, vistas, seller); } catch (e) { plan = {saltar: 'no_se_pudo_leer', detalle: e.code ?? String(e)}; }
    if (plan.saltar) { registro[id] = {estado: 'salteada', motivo: plan.saltar, detalle: plan.detalle, fecha}; log(`${id}\tsalteada\t${plan.saltar}`); guardar(); if (plan.saltar === 'otra_cuenta') corte = 'otra_cuenta'; continue; }
    hechas++;
    if (!aplicar) { log(`${id}\tharia: de ${plan.antes.length} fotos quedan ${plan.quedan.length}`); continue; }
    // Lo de antes se guarda ANTES de escribir.
    registro[id] = {estado: 'en_curso', fecha, antes: plan.antes, sacadas: plan.sacar}; guardar();
    let problema = null, detalle;
    try { await ml.put(`/items/${id}`, {pictures: plan.quedan.map(f => ({id: f}))}); } catch (e) { problema = 'mercado_libre_no_lo_acepto'; detalle = {code: e.code, ...(e.detalle ?? {})}; }
    for (let intento = 0; !problema || problema === 'por_comprobar'; intento++) { // la lectura puede tardar unos segundos en reflejar el cambio
      await sleep(2000 * (intento + 1));
      let item; try { item = await leer(id); } catch { item = null; }
      problema = item ? comprobar(previo, item, plan) : 'no_se_pudo_comprobar';
      if (item) registro[id].despues = idsDe(item);
      if (!problema || intento >= 3 || problema === 'dejo_de_estar_activa') break;
      problema = 'por_comprobar';
      if (item) registro[id].ultimo = comprobar(previo, item, plan);
    }
    if (problema) {
      fallas++; registro[id] = {...registro[id], estado: 'fallo', motivo: problema, detalle};
      if (problema === 'dejo_de_estar_activa' || fallas >= 3) corte = problema; // algo anda mal: se frena todo
    } else registro[id].estado = 'hecha';
    log(`${id}\t${registro[id].estado}\t${problema ?? ''}\tfotos ${plan.antes.length} a ${registro[id].despues?.length ?? '?'}${detalle ? '\t' + JSON.stringify(detalle) : ''}`);
    guardar(); await sleep(700);
  }
  const cuenta = {}; for (const r of Object.values(registro)) { const k = r.estado + (r.motivo ? ':' + r.motivo : ''); cuenta[k] = (cuenta[k] ?? 0) + 1; }
  return {en_esta_corrida: hechas, fallas, corte, registro: cuenta};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [inf, vis, reg] = process.argv.slice(2), arg = process.argv.indexOf('--cuantas');
  const cuantas = Number(process.argv[arg + 1]);
  if (arg < 0 || !Number.isInteger(cuantas) || cuantas < 1) throw new Error('falta --cuantas');
  const registro = existsSync(reg) ? JSON.parse(readFileSync(reg, 'utf8')) : {};
  const casos = JSON.parse(readFileSync(inf, 'utf8')).casos.filter(c => c.motivos.includes(MOTIVO) && !c.catalogo);
  const r = await correr({ml: crearCliente(fuenteTokenD1(CUENTAS.libros), {concurrencia: 1}), casos, vistas: JSON.parse(readFileSync(vis, 'utf8')), registro, seller: CUENTAS.libros.sellerId, cuantas,
    aplicar: process.argv.includes('--aplicar'), guardar: () => writeFileSync(reg, JSON.stringify(registro, null, 1))});
  console.log(JSON.stringify({lista: casos.length, ...r}));
  if (r.corte || r.fallas) process.exitCode = 1;
}

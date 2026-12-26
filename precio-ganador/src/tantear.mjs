// Tanteo de subidas en catálogo para Amado Libros (Seba, 08/12/2026, opción 1: "andando siempre", sin Chrome).
//
//   node precio-ganador/src/tantear.mjs --cuenta libros --estado DIR --ganando ARCHIVO --salida DIR [--real] [--correo]
//
// Mercado Libre no deja leer el precio de los competidores por API (403 desde el 23/11/2026), pero sí dice
// si ganamos la ficha (price_to_win: winning). Con eso alcanza para subir tanteando:
//   - si ganamos, sube un escalón chico (5 %);
//   - si en la corrida siguiente seguimos ganando, puede subir otro; si perdimos, Precio Ganador baja al
//     precio para ganar (ese es el techo) y el tanteo no lo vuelve a probar por 7 días;
//   - también levanta las que Precio Ganador bajó y hoy ganan: desde el 403 no tenían cómo volver a subir.
// Cuidados: nada con promoción o descuento a la vista, nada con automatización de ML, tope de 40 % sobre el
// precio base, 2 escalones por publicación por día, 20 subidas por corrida y 60 por día, piso de la cuenta.
// Si subió y pasan 21 días sin vender una unidad, vuelve al precio base.
// Modo: precio-ganador/tanteo.json ("real" cambia precios; cualquier otro valor sólo arma la lista).
// El log sólo lleva conteos (el repo es público); la lista va al archivo de salida (repo privado) y al mail.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTAS, fechaMontevideo } from './config.mjs';
import { fuenteTokenD1 } from './token.mjs';
import { crearCliente } from './ml.mjs';
import { detalle } from './publicaciones.mjs';
import { promocionActiva } from './competencia.mjs';
import { automatizadaMl } from './automatizada-ml.mjs';
import { formatoML, avisoUnico } from '../../scripts/lib/mail-ml.mjs';
import { nextInternalEmailAt } from '../../functions/_shared/internal-email-schedule.js';

export const TANTEO = { escalon: 0.05, pasoMinimo: 10, topeSobreBase: 0.40, diasSinReintento: 7, diasSinVenta: 21, pasosPorDia: 2, maxPorCorrida: 20, maxPorDia: 60, maxRevisar: 300, horasPromoVista: 24 };
const DIA = 86400_000;

// Parte pura (con tests). Decide una publicación que HOY gana su ficha de catálogo.
//   item   detalle normalizado (price, vendidos, original_price, ...)
//   previo entrada del estado de Precio Ganador, o undefined
//   mem    memoria del tanteo: { base, ultimo_cambio, vendidos_al_cambio, dia, pasos_dia, vuelta_fecha }
// Devuelve { accion: 'subir' | 'volver' | 'nada', precio?, motivo }.
export function decidirTanteo({ item, previo, mem, piso = null, excluida = null, ahora = Date.now(), r = TANTEO }) {
  const nada = motivo => ({ accion: 'nada', motivo });
  const precio = Number(item.price);
  if (excluida) return nada('excluida a mano');
  if (item.status !== 'active' || !item.catalog_listing) return nada('no es de catálogo activa');
  if (item.currency_id !== 'UYU') return nada('no está en pesos');
  if (item.variaciones) return nada('tiene variaciones');
  if (item.precio_dinamico) return nada('precio administrado por Mercado Libre');
  if (item.original_price !== null && item.original_price !== undefined) return nada('descuento a la vista');
  if (!(precio > 0)) return nada('sin precio');
  if (previo?.pendiente) return nada('cambio a medias en Precio Ganador');
  if (previo && Number(previo.precio_aplicado) !== precio) return nada('precio distinto del que aplicó el sistema');
  const m = mem ?? {};
  const base = Number(m.base) > 0 ? Number(m.base) : precio;
  // Subió por tanteo y pasó el plazo sin vender una unidad: vuelve al precio base.
  if (m.ultimo_cambio && precio > base && Number.isFinite(item.vendidos) && Number.isFinite(m.vendidos_al_cambio)
    && item.vendidos <= m.vendidos_al_cambio && ahora - Date.parse(m.ultimo_cambio) >= r.diasSinVenta * DIA) {
    if (piso !== null && base < piso) return nada(`volvería al base, debajo del piso ${piso}`);
    return { accion: 'volver', precio: base, motivo: `subió y pasó ${r.diasSinVenta} días sin vender` };
  }
  if (m.vuelta_fecha && ahora - Date.parse(m.vuelta_fecha) < r.diasSinVenta * DIA) return nada('volvió al base hace poco');
  // Perdió hace poco con un precio más alto (memoria de Precio Ganador): ese es el techo, no se reintenta todavía.
  if (previo?.perdio_fecha && ahora - Date.parse(previo.perdio_fecha) < r.diasSinReintento * DIA) return nada(`techo encontrado: perdió en ${previo.perdio_en}`);
  if (m.dia === fechaMontevideo(new Date(ahora)) && Number(m.pasos_dia ?? 0) >= r.pasosPorDia) return nada('ya subió sus escalones de hoy');
  const tope = Math.floor(base * (1 + r.topeSobreBase));
  if (precio >= tope) return nada('ya está en el tope de 40 % sobre el base');
  // Pesos enteros (hay publicaciones con centavos, ej. 3087.5).
  const objetivo = Math.min(Math.floor(precio + Math.max(r.pasoMinimo, Math.floor(precio * r.escalon))), tope);
  if (objetivo - precio < r.pasoMinimo) return nada('queda menos de 10 pesos hasta el tope');
  if (piso !== null && objetivo < piso) return nada(`debajo del piso ${piso}`);
  return { accion: 'subir', precio: objetivo, motivo: `gana la ficha: escalón de ${objetivo - precio}` };
}

// Orden de trabajo: primero las que más venden (ahí está la plata). Función pura.
export const ordenar = items => [...items].sort((a, b) => (Number(b.vendidos) || 0) - (Number(a.vendidos) || 0));

const link = id => `https://articulo.mercadolibre.com.uy/${String(id).replace('MLU', 'MLU-')}`;

// Texto de la lista "Precios a ajustar" (Seba la pidió con este formato el 08/12/2026). Función pura.
export function listaTexto(cambios, { real }) {
  if (!cambios.length) return real ? 'Hoy no hubo precios para subir.' : 'Simulacro: hoy no habría precios para subir.';
  const verbo = c => c.accion === 'volver' ? (real ? 'volvió' : 'volvería') : (real ? 'subió' : 'subiría');
  const l = [real ? `Precios ajustados hoy por el tanteo: ${cambios.length}.` : `SIMULACRO, no se tocó ningún precio. El tanteo ajustaría ${cambios.length} precios:`, ''];
  for (const c of cambios) l.push(`- ${c.titulo}: ${verbo(c)} de $${c.antes} a $${c.despues}. ${c.motivo}. ${link(c.id)}`);
  return l.join('\n');
}

async function enviar({ asunto, texto }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return 'sin_credenciales';
  if (!(await avisoUnico('tanteo-lista-libros'))) return 'ya_enviado';
  const to = (process.env.PRECIO_GANADOR_EMAIL_TO || 'undiaes@gmail.com').split(',').map(x => x.trim()).filter(Boolean);
  const from = process.env.REPORT_EMAIL_FROM || 'Amado Libros <web@notificaciones.amadolibros.com>';
  const f = formatoML({ app: 'GitHub Actions de amadolibros-web', proyecto: 'Precio Ganador (Amado Libros) - tanteo de subidas', cometido: 'Lista diaria de precios a ajustar: dónde hay lugar para subir sin perder la ficha', texto,
    desactivar: ['Pasar a real o pausar: precio-ganador/tanteo.json ("real" | "simulacro" | "off").', 'Sacar este mail: quitar --correo del paso Tanteo en .github/workflows/precio-ganador.yml.'] });
  try {
    const res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `tanteo-libros-${fechaMontevideo()}` },
      body: JSON.stringify({ scheduled_at: nextInternalEmailAt(), from, to, subject: asunto, html: f.html, text: f.texto }), signal: AbortSignal.timeout(30000) });
    return res.ok ? 'enviado' : res.status === 409 ? 'ya_enviado' : `error_${res.status}`;
  } catch { return 'error_transporte'; }
}

const leer = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { if (e?.code === 'ENOENT') return d; throw e; } };
const guardar = (f, j) => { writeFileSync(f + '.tmp', JSON.stringify(j, null, 2) + '\n'); renameSync(f + '.tmp', f); };

async function main() {
  const args = process.argv.slice(2);
  const opt = (n, d = null) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
  const cuenta = CUENTAS[opt('cuenta')];
  // Sólo Amado Libros (decisión de Seba del 08/12/2026).
  if (cuenta?.clave !== 'libros') { console.error('El tanteo sólo corre con --cuenta libros'); process.exit(2); }
  const modo = leer(new URL('../tanteo.json', import.meta.url), {})[cuenta.clave] ?? 'off';
  if (modo === 'off') { console.log('Tanteo apagado (precio-ganador/tanteo.json)'); return; }
  const real = modo === 'real' && args.includes('--real');
  const dir = opt('estado', 'state'), salida = opt('salida', 'salida'), archivoGanando = opt('ganando');
  if (!archivoGanando || !existsSync(archivoGanando)) { console.log('Sin lista de fichas ganadas de esta corrida: no se tantea.'); return; }
  const ganando = leer(archivoGanando, { ids: [] }).ids ?? [];
  const archivoEstado = join(dir, `${cuenta.clave}.json`), archivoMem = join(dir, `tanteo-${cuenta.clave}.json`);
  const estado = leer(archivoEstado, null);
  if (!estado || typeof estado.publicaciones !== 'object') throw new Error('estado_ilegible');
  const mem = leer(archivoMem, { publicaciones: {} });
  const hoy = fechaMontevideo(), ahoraIso = new Date().toISOString();
  if (mem.dia !== hoy) { mem.dia = hoy; mem.subidas_dia = 0; mem.cambios = []; }
  const excluir = leer(new URL(`../excluir/${cuenta.clave}.json`, import.meta.url), {});
  const pisos = leer(new URL(`../pisos/${cuenta.clave}.json`, import.meta.url), {});
  const excluida = id => { const e = excluir[id]; return e && Date.parse(e.hasta + 'T23:59:59-03:00') > Date.now() ? 'excluida' : null; };
  const pisoDe = id => Math.max(Number(pisos[id]) || 0, Number(cuenta.minimo) || 0) || null;

  const ml = crearCliente(fuenteTokenD1(cuenta), { concurrencia: 2 });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== cuenta.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });
  const items = await detalle(ml, ganando);
  const conteo = { ganando: ganando.length, candidatas: 0, revisadas: 0, subidas: 0, vueltas: 0, promo: 0, automatizadas: 0, ya_no_gana: 0, errores: 0, no_verificadas: 0 };
  const motivos = {}, propuestas = [];
  const planes = [];
  for (const item of ordenar([...items.values()])) {
    const d = decidirTanteo({ item, previo: estado.publicaciones[item.id], mem: mem.publicaciones[item.id], piso: pisoDe(item.id), excluida: excluida(item.id) ?? (estado.a_mano?.[item.id] ? 'a mano' : null) });
    if (d.accion === 'nada') { const k = d.motivo.replace(/\d+/g, 'N'); motivos[k] = (motivos[k] ?? 0) + 1; continue; }
    planes.push({ item, d });
  }
  conteo.candidatas = planes.length;
  const cupo = () => Math.min(TANTEO.maxPorCorrida - conteo.subidas, TANTEO.maxPorDia - mem.subidas_dia);
  for (const { item, d } of planes) {
    if (d.accion === 'subir' && cupo() <= 0) continue;
    if (conteo.revisadas >= TANTEO.maxRevisar) break;
    // Con promoción vista hace menos de un día: no se vuelve a preguntar (en la primera corrida 107 de 120 la tenían).
    const vista = mem.publicaciones[item.id]?.promo_vista;
    if (vista && Date.now() - Date.parse(vista) < TANTEO.horasPromoVista * 3600_000) { conteo.promo_recordada = (conteo.promo_recordada ?? 0) + 1; continue; }
    conteo.revisadas++;
    const id = item.id;
    try {
      // Justo antes de tocar: sigue ganando, sin promoción y sin automatización de ML.
      if (d.accion === 'subir') {
        const ptw = String((await ml.get(`/items/${id}/price_to_win?version=v2`))?.status ?? '');
        if (ptw !== 'winning') { conteo.ya_no_gana++; continue; }
      }
      const promo = await promocionActiva(ml, id);
      if (promo !== false) { conteo.promo++; if (promo === true) mem.publicaciones[id] = { ...(mem.publicaciones[id] ?? {}), promo_vista: ahoraIso }; continue; }
      const auto = await automatizadaMl(ml, id);
      if (auto !== false) { conteo.automatizadas++; continue; }
    } catch (e) { if (e?.fatal || e?.status === 429) throw e; conteo.errores++; continue; }
    const cambio = { id, titulo: String(item.title ?? '').slice(0, 70), antes: item.price, despues: d.precio, accion: d.accion, motivo: d.motivo };
    if (!real) { propuestas.push(cambio); d.accion === 'subir' ? conteo.subidas++ : conteo.vueltas++; continue; }
    try {
      await ml.put(`/items/${id}`, { price: d.precio });
      const leido = (await detalle(ml, [id])).get(id);
      if (leido?.price !== d.precio) { conteo.no_verificadas++; continue; }
      const previo = estado.publicaciones[id], m = mem.publicaciones[id] ?? {};
      if (d.accion === 'volver') {
        delete estado.publicaciones[id];
        if (estado.vistos) estado.vistos[id] = d.precio;
        mem.publicaciones[id] = { base: d.precio, vuelta_fecha: ahoraIso };
        conteo.vueltas++;
      } else {
        // Queda en el estado de Precio Ganador con precio_original = el nuevo: si pierde la ficha, lo baja hasta ganar.
        estado.publicaciones[id] = { ...(previo ?? {}), titulo: String(item.title ?? '').slice(0, 80), precio_original: Math.max(Number(previo?.precio_original) || 0, d.precio), precio_aplicado: d.precio,
          precio_anterior: Number(item.price), subida: true, tanteo: true, fecha_primera_baja: previo?.fecha_primera_baja ?? ahoraIso, fecha: ahoraIso, ganando: 0 };
        mem.publicaciones[id] = { base: Number(m.base) > 0 ? Number(m.base) : Number(item.price), ultimo_cambio: ahoraIso, vendidos_al_cambio: Number.isFinite(item.vendidos) ? item.vendidos : null, dia: hoy, pasos_dia: (m.dia === hoy ? Number(m.pasos_dia ?? 0) : 0) + 1 };
        conteo.subidas++; mem.subidas_dia++;
      }
      mem.cambios.push(cambio);
      // Después de CADA cambio, los dos archivos a disco: si la corrida se corta, lo hecho queda registrado.
      guardar(archivoEstado, estado); guardar(archivoMem, mem);
    } catch (e) { if (e?.fatal) throw e; conteo.errores++; }
  }
  if (!real) mem.propuestas = { fecha: ahoraIso, lista: propuestas };
  guardar(archivoMem, mem);
  mkdirSync(salida, { recursive: true });
  const lista = real ? mem.cambios : propuestas;
  writeFileSync(join(salida, `tanteo-${cuenta.clave}.md`), `# Tanteo de subidas · ${cuenta.nombre} · ${hoy}\n\n${listaTexto(lista, { real })}\n\nConteos: ${JSON.stringify(conteo)}\nMotivos sin cambio: ${JSON.stringify(motivos)}\n`);
  if (args.includes('--correo')) console.log('Correo:', await enviar({ asunto: real ? `Precios a ajustar: el tanteo subió ${lista.length} hoy` : `Precios a ajustar (simulacro): ${lista.length} subirían hoy`, texto: listaTexto(lista, { real }) }));
  console.log(JSON.stringify({ modo: real ? 'real' : 'simulacro', ...conteo }));
  if (conteo.no_verificadas) process.exit(1);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('tantear:', e?.code ?? e?.message ?? 'error'); process.exit(1); });

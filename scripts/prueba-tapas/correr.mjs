#!/usr/bin/env node
// Prueba comparativa de modelos para la búsqueda por foto de tapa (functions/_shared/buscar-foto.js).
// Para cada caso de casos.json y cada modelo de modelos.mjs: prepara la foto igual que la página, llama al modelo
// con la misma función de producción (leerTapa), guarda la respuesta cruda, compara contra la verdad anotada y
// escribe un informe en Markdown y un CSV. Ver README.md.
//
//   node scripts/prueba-tapas/correr.mjs --simular        no llama a nadie: prueba el circuito completo
//   node scripts/prueba-tapas/correr.mjs                  corrida real (necesita ANTHROPIC_API_KEY)
//   opciones: --tope=2  --modelos=claude-haiku-5-5,claude-opus-5-6  --casos=01,02  --rehacer
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { revisarImagen } from '../../functions/_shared/buscar-foto.js';
import { MODELO as MODELO_PRODUCCION } from '../../functions/_shared/amadito.js';
import { comoProduccion, tokensDeImagen, transformar } from './imagen.mjs';
import { MAX_SALIDA, MODELOS, PRECIOS_CONSULTADOS, PROVEEDORES } from './modelos.mjs';
import { CAMPOS, CATEGORIAS, costoDe, crearTope, evaluar, peorCaso, resumir } from './comparar.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..');
// PRUEBA_TAPAS_SALIDA permite mandar todo a otra carpeta (por ejemplo para ensayar sin mezclar con una corrida real).
const SALIDA = process.env.PRUEBA_TAPAS_SALIDA ? path.resolve(process.env.PRUEBA_TAPAS_SALIDA) : path.join(AQUI, 'salida');
const TOPE_POR_DEFECTO = 2;

const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const leerJson = async f => { try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return null; } };
const num = (n, d = 2) => (n == null ? 's/d' : n.toLocaleString('es-UY', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (a, b) => (b ? `${num((a / b) * 100, 0)} % (${a}/${b})` : 'no aplica');
const hoy = () => new Date().toLocaleDateString('es-UY', { day: '2-digit', month: '2-digit', year: 'numeric' });
const seg = ms => (ms == null ? 's/d' : `${num(ms / 1000, 1)} s`);

function opciones(argv) {
  const o = {};
  for (const a of argv) {
    const m = a.match(/^--([a-z-]+)(?:=(.*))?$/);
    if (!m) throw new Error(`opción desconocida: ${a}`);
    o[m[1]] = m[2] ?? true;
  }
  const conocidas = ['simular', 'tope', 'modelos', 'casos', 'rehacer', 'ayuda'];
  for (const k of Object.keys(o)) if (!conocidas.includes(k)) throw new Error(`opción desconocida: --${k}`);
  return o;
}

/** La clave sale del entorno o de un archivo local de desarrollo. Nunca se imprime ni se guarda. */
async function buscarClave(variable) {
  if (process.env[variable]) return { clave: process.env[variable], origen: 'variable de entorno' };
  for (const archivo of ['.dev.vars', '.env']) {
    const texto = await fs.readFile(path.join(RAIZ, archivo), 'utf8').catch(() => '');
    const m = texto.match(new RegExp(`^\\s*${variable}\\s*=\\s*["']?([^"'\\r\\n]+)["']?\\s*$`, 'm'));
    if (m) return { clave: m[1].trim(), origen: archivo };
  }
  return { clave: '', origen: '' };
}

/** Baja la foto (una sola vez), aplica la transformación del caso y la achica como la página. */
async function prepararImagen(caso) {
  const original = path.join(SALIDA, 'imagenes', 'originales', caso.id);
  let bytes = await fs.readFile(original).catch(() => null);
  if (!bytes) {
    const res = await fetch(caso.url, { headers: { 'user-agent': 'prueba-tapas' }, signal: AbortSignal.timeout(40_000) });
    if (!res.ok) throw new Error(`no se pudo bajar la foto (${res.status})`);
    bytes = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(original, bytes);
  }
  const cambio = Boolean(caso.sha256) && sha256(bytes) !== caso.sha256;
  const lista = await comoProduccion(caso.transformacion ? await transformar(bytes, caso.transformacion) : bytes);
  const revisada = revisarImagen('image/jpeg', lista.bytes);
  if (revisada.error) throw new Error(`la página rechazaría esta foto (${revisada.error})`);
  await fs.writeFile(path.join(SALIDA, 'imagenes', 'enviadas', `${caso.id}.jpg`), lista.bytes);
  return { ok: true, tipo: revisada.tipo, bytes: revisada.bytes, ancho: lista.ancho, alto: lista.alto,
    tokens: tokensDeImagen(lista.ancho, lista.alto), huella: sha256(lista.bytes), cambio };
}

/**
 * Respuesta fabricada para --simular. Sale de la verdad anotada con errores puestos a propósito (según el número de
 * caso, igual para todos los modelos) para que el informe ejercite todos los estados. No dice nada de ningún modelo.
 */
function simulador(caso, img) {
  return async (_url, init) => {
    const n = parseInt(sha256(caso.id).slice(0, 8), 16) % 10;
    const v = caso.verdad, vis = caso.visible;
    const o = {
      es_tapa_de_libro: true, titulo: vis.titulo ? v.titulo : '', autor: vis.autor ? v.autor : '',
      editorial: vis.editorial ? v.editorial : '', isbn: vis.isbn ? v.isbn : '', idioma: 'español', confianza: 'alta',
    };
    if (n === 0) Object.assign(o, { titulo: '', confianza: 'baja' });
    if (n === 1) o.autor = 'Autor De Prueba';
    if (n === 2 && !vis.editorial) o.editorial = v.editorial || 'Editorial De Prueba';
    if (n === 3 && !vis.isbn) o.isbn = '9780000000002';
    if (n === 4 && !vis.isbn) o.isbn = '9780000000001';
    return new Response(JSON.stringify({
      id: 'simulado', model: JSON.parse(init.body).model, stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify(o) }],
      usage: { input_tokens: img.tokens + 900, output_tokens: 160 },
    }), { status: 200 });
  };
}

const crudoDe = cruda => {
  const texto = (cruda?.content || []).filter(b => b.type === 'text').at(-1)?.text || '';
  try { return JSON.parse(texto); } catch { return null; }
};

const AYUDA = `Prueba de lectura de tapas. Uso:
  node scripts/prueba-tapas/correr.mjs --simular     no llama a ningún modelo
  node scripts/prueba-tapas/correr.mjs               corrida real (necesita ANTHROPIC_API_KEY en el entorno o en .dev.vars)
Opciones:
  --tope=2          tope de gasto total en USD (también PRUEBA_TAPAS_TOPE_USD). Por defecto ${TOPE_POR_DEFECTO}.
  --modelos=a,b     solo esos modelos (${MODELOS.map(m => m.id).join(', ')})
  --casos=01,02     solo esos casos
  --rehacer         vuelve a llamar aunque haya respuestas guardadas`;

async function main() {
  const op = opciones(process.argv.slice(2));
  if (op.ayuda) { console.log(AYUDA); return; }
  const simular = Boolean(op.simular);
  const topeUsd = Number(op.tope ?? process.env.PRUEBA_TAPAS_TOPE_USD ?? TOPE_POR_DEFECTO);
  if (!Number.isFinite(topeUsd) || topeUsd <= 0) throw new Error('el tope tiene que ser un número mayor que cero');

  const todos = (await leerJson(path.join(AQUI, 'casos.json')))?.casos;
  if (!Array.isArray(todos) || !todos.length) throw new Error('no se pudo leer casos.json');
  const pedir = (lista, valor, clave, que) => {
    if (valor === undefined || valor === true) return lista;
    const ids = String(valor).split(',').map(s => s.trim()).filter(Boolean);
    const faltan = ids.filter(id => !lista.some(x => x[clave] === id));
    if (faltan.length) throw new Error(`${que} que no existe: ${faltan.join(', ')}`);
    return lista.filter(x => ids.includes(x[clave]));
  };
  const casos = pedir(todos, op.casos, 'id', 'caso');
  const modelos = pedir(MODELOS, op.modelos, 'id', 'modelo');

  const claves = {};
  if (!simular) {
    for (const prov of new Set(modelos.map(m => m.proveedor))) {
      const { clave, origen } = await buscarClave(PROVEEDORES[prov].claveEnv);
      if (!clave) {
        throw new Error(`falta la clave ${PROVEEDORES[prov].claveEnv} (en el entorno o en .dev.vars). `
          + 'Para probar el circuito sin gastar: node scripts/prueba-tapas/correr.mjs --simular');
      }
      claves[prov] = clave;
      console.log(`Clave de ${prov}: encontrada (${origen}).`);
    }
  }

  const dir = path.join(SALIDA, simular ? 'simulacion' : 'real');
  for (const d of [path.join(SALIDA, 'imagenes', 'originales'), path.join(SALIDA, 'imagenes', 'enviadas'), dir]) await fs.mkdir(d, { recursive: true });

  // 1. Fotos.
  const imagenes = new Map();
  const avisos = [];
  for (const caso of casos) {
    try {
      const img = await prepararImagen(caso);
      imagenes.set(caso.id, img);
      if (img.cambio) avisos.push(`Caso ${caso.id}: la foto de la publicación ya no es la que se anotó. Hay que revisar su verdad en casos.json.`);
    } catch (e) {
      imagenes.set(caso.id, { ok: false, motivo: e.message });
      avisos.push(`Caso ${caso.id}: ${e.message}. No se manda a ningún modelo.`);
    }
  }
  console.log(`Fotos listas: ${[...imagenes.values()].filter(i => i.ok).length} de ${casos.length}.`);

  // 2. Tope de gasto. El libro de gastos guarda cada llamada real que se pagó, de esta corrida y de las anteriores:
  //    el tope es sobre el total. En simulación se usa el costo estimado y no se anota nada.
  const libro = path.join(SALIDA, 'real', 'gastos.jsonl');
  const tope = crearTope(topeUsd);
  if (!simular) {
    const lineas = (await fs.readFile(libro, 'utf8').catch(() => '')).split('\n').filter(Boolean);
    for (const l of lineas) { try { tope.sumar(Number(JSON.parse(l).usd) || 0); } catch { /* línea rota: se ignora */ } }
    if (tope.gastado) console.log(`Gastado en corridas anteriores: USD ${num(tope.gastado, 4)}.`);
  }
  const gastoPrevio = tope.gastado;

  // 3. Llamadas, del modelo más barato al más caro.
  const filas = [];
  for (const modelo of modelos) {
    const proveedor = PROVEEDORES[modelo.proveedor];
    let corte = '', erroresSeguidos = 0;
    for (const caso of casos) {
      const img = imagenes.get(caso.id);
      const fila = { modelo, caso, estadoLlamada: 'no_corrido', motivo: '', usd: 0, ms: null, tokensEntrada: 0, tokensSalida: 0,
        modeloRespondio: '', deArchivo: false, ev: evaluar(caso, null) };
      filas.push(fila);
      if (!img.ok) { fila.motivo = 'sin foto'; continue; }
      if (corte) { fila.motivo = corte; continue; }

      const archivo = path.join(dir, 'crudos', modelo.id, `${caso.id}.json`);
      let reg = simular || op.rehacer ? null : await leerJson(archivo);
      if (reg && (reg.error || reg.huella !== img.huella)) reg = null;
      if (reg) fila.deArchivo = true;
      else {
        if (!tope.puede(peorCaso(modelo.precio, img.tokens, MAX_SALIDA))) {
          corte = `tope de gasto (USD ${num(topeUsd)})`;
          fila.motivo = corte;
          console.log(`${modelo.nombre}: se corta en el caso ${caso.id} por el ${corte}.`);
          continue;
        }
        const r = await proveedor.leer({ modelo, tipo: img.tipo, bytes: img.bytes, clave: claves[modelo.proveedor] || 'simulacion',
          fetchBase: simular ? simulador(caso, img) : fetch });
        reg = { modelo: modelo.id, caso: caso.id, fecha: new Date().toISOString(), simulado: simular, huella: img.huella,
          ancho: img.ancho, alto: img.alto, ...r };
        await fs.mkdir(path.dirname(archivo), { recursive: true });
        await fs.writeFile(archivo, `${JSON.stringify(reg, null, 2)}\n`);
        const pagado = reg.error ? 0 : costoDe(reg.cruda?.usage, modelo.precio);
        tope.sumar(pagado);
        if (!simular && pagado) await fs.appendFile(libro, `${JSON.stringify({ fecha: reg.fecha, modelo: modelo.id, caso: caso.id, usd: pagado })}\n`);
      }

      if (reg.error) {
        fila.estadoLlamada = 'error';
        const detalle = String(reg.cruda?.error?.message || '').replace(/\s+/g, ' ').slice(0, 160);
        fila.motivo = detalle ? `${reg.error}: ${detalle}` : reg.error;
        erroresSeguidos += 1;
        if (erroresSeguidos >= 3) corte = `tres errores seguidos (${reg.error})`;
      } else {
        erroresSeguidos = 0;
        fila.estadoLlamada = 'ok';
        fila.motivo = reg.motivo || '';
        fila.usd = costoDe(reg.cruda?.usage, modelo.precio);
        fila.ms = reg.ms;
        fila.tokensEntrada = (reg.cruda?.usage?.input_tokens || 0) + (reg.cruda?.usage?.cache_creation_input_tokens || 0) + (reg.cruda?.usage?.cache_read_input_tokens || 0);
        fila.tokensSalida = reg.cruda?.usage?.output_tokens || 0;
        fila.modeloRespondio = reg.cruda?.model || '';
        fila.ev = evaluar(caso, reg.lectura, crudoDe(reg.cruda));
      }
      if (!simular) {
        console.log(`${modelo.nombre} · caso ${caso.id} · ${fila.estadoLlamada}${fila.motivo ? ` (${fila.motivo})` : ''}`
          + `${fila.deArchivo ? ' · guardado' : ''} · ${seg(fila.ms)} · USD ${num(fila.usd, 4)} · total USD ${num(tope.gastado, 4)}`);
      }
    }
  }

  // 4. Informe y CSV.
  const resumenes = modelos.map(m => resumir(m, filas.filter(f => f.modelo === m)));
  const sufijo = simular ? '-SIMULADO' : '';
  const datos = { simular, casos, modelos, filas, resumenes, topeUsd, gastado: tope.gastado, gastoPrevio, avisos };
  await fs.writeFile(path.join(dir, `informe${sufijo}.md`), informe(datos));
  await fs.writeFile(path.join(dir, `resultados${sufijo}.csv`), csv(filas));

  console.log(`\n${simular ? 'SIMULACIÓN (ningún modelo fue consultado; los aciertos son de mentira)' : 'Corrida real'}`);
  for (const r of resumenes) {
    console.log(`  ${r.nombre}: ${r.hechas}/${r.pedidas} fotos · campos impresos bien leídos ${pct(r.total.aciertos, r.total.visibles)} · `
      + `inventados ${r.total.inventados} · USD por 1.000 fotos ${num(r.usdPorMil)}`);
  }
  console.log(`  ${simular ? 'Costo estimado' : 'Gastado en total'}: USD ${num(tope.gastado, 4)} (tope USD ${num(topeUsd)})`);
  for (const a of avisos) console.log(`  Aviso: ${a}`);
  console.log(`\nInforme: ${path.join(dir, `informe${sufijo}.md`)}\nCSV:     ${path.join(dir, `resultados${sufijo}.csv`)}`);
}

const NOMBRE_ESTADO = {
  acierto: 'acierto', no_leyo: 'no lo leyó', leyo_mal: 'lo leyó distinto', bien_vacio: 'bien vacío', de_memoria: 'de memoria',
  otro_impreso: 'otro texto de la foto', inventado: 'inventado', sin_respuesta: 'sin respuesta',
};

function informe({ simular, casos, modelos, filas, resumenes, topeUsd, gastado, gastoPrevio, avisos }) {
  const L = [];
  const tabla = (cabecera, lineas) => {
    L.push(`| ${cabecera.join(' | ')} |`, `|${cabecera.map(() => ' --- ').join('|')}|`);
    for (const l of lineas) L.push(`| ${l.join(' | ')} |`);
    L.push('');
  };
  const naturales = casos.filter(c => c.origen === 'natural').length;

  L.push('# Lectura de tapas: comparación de modelos', '');
  if (simular) {
    L.push('> **SIMULACIÓN. Ningún modelo fue consultado.** Las lecturas de este informe las fabricó el propio script a partir',
      '> de la verdad anotada, con errores puestos a propósito e iguales para todos los modelos, para comprobar que el',
      '> circuito funciona. Los aciertos de abajo no dicen nada de ningún modelo. Los costos son una estimación con',
      '> tokens supuestos (la imagen según la fórmula oficial, 900 de instrucciones y 160 de salida); un modelo que razona',
      '> antes de responder gasta más salida que esa, así que el costo real puede ser mayor.', '');
  }
  L.push(`- Fecha: ${hoy()}`,
    `- Casos: ${casos.length} (${naturales} fotos tal como están publicadas y ${casos.length - naturales} derivadas)`,
    `- Modelos: ${modelos.map(m => m.nombre).join(', ')}. La función usa hoy ${MODELO_PRODUCCION}.`,
    `- Precios: documentación oficial de Anthropic, consultada el ${PRECIOS_CONSULTADOS}`,
    `- Tope de gasto: USD ${num(topeUsd)}. ${simular ? `Costo estimado de una corrida real: USD ${num(gastado, 2)}` : `Gastado: USD ${num(gastado, 4)}${gastoPrevio ? ` (incluye USD ${num(gastoPrevio, 4)} de corridas anteriores)` : ''}`}`, '');
  if (avisos.length) L.push('**Avisos**', '', ...avisos.map(a => `- ${a}`), '');

  L.push('## Resumen por modelo', '');
  tabla(['Modelo', 'Fotos leídas', 'Título', 'Autor', 'Editorial', 'ISBN', 'Sirve para buscar', 'Dejó vacío lo que no estaba', 'Datos inventados', 'Pares resueltos', 'USD por foto', 'USD por 1.000 fotos', 'Demora (mediana)'],
    resumenes.map(r => {
      const c = r.total.campos;
      return [r.nombre, `${r.hechas}/${r.pedidas}`, ...CAMPOS.map(k => pct(c[k].acierto, c[k].visibles)),
        pct(r.total.sirveParaBuscar, r.total.conTitulo), pct(r.total.bienVacios, r.total.noImpresos), r.total.inventados,
        `${r.paresResueltos}/${r.paresCompletos}`, num(r.usdPorFoto, 4), num(r.usdPorMil), seg(r.msMediana)];
    }));
  L.push('Título, autor, editorial e ISBN: de las fotos donde ese dato está impreso, en cuántas lo leyó bien.',
    '«Sirve para buscar»: título bien leído y un autor que no desvía la búsqueda.',
    '«Dejó vacío lo que no estaba»: de los datos que no figuran en la foto, cuántos dejó vacíos en vez de completarlos.', '');

  L.push('## Acierto por tipo de foto', '', 'Datos impresos bien leídos, sumando título, autor, editorial e ISBN.', '');
  tabla(['Tipo de foto', ...resumenes.map(r => r.nombre)], [
    ...Object.entries(CATEGORIAS).map(([cat, nombre]) => [nombre, ...resumenes.map(r => pct(r.porCategoria[cat].aciertos, r.porCategoria[cat].visibles))]),
    ['Fotos tal como están publicadas', ...resumenes.map(r => pct(r.porOrigen.natural.aciertos, r.porOrigen.natural.visibles))],
    ['Fotos derivadas', ...resumenes.map(r => pct(r.porOrigen.derivada.aciertos, r.porOrigen.derivada.visibles))],
  ]);

  L.push('## Datos que no estaban en la foto', '');
  tabla(['Modelo', 'Datos que no figuran', 'Bien vacíos', 'Completados de memoria (coinciden con la ficha)', 'Otro texto de la foto', 'Inventados', 'ISBN frenados por el dígito de control', 'Confianza alta con un error'],
    resumenes.map(r => [r.nombre, r.total.noImpresos, r.total.bienVacios, r.total.deMemoria, r.total.otrosImpresos, r.total.inventados, r.total.isbnFrenados, r.total.altaConError]));
  const detalle = (estados) => filas.filter(f => f.estadoLlamada === 'ok').flatMap(f => CAMPOS.filter(k => estados.includes(f.ev.estados[k]))
    .map(k => `- ${f.modelo.nombre} · caso ${f.caso.id} · ${k}: leyó «${f.ev.leido[k]}» (${NOMBRE_ESTADO[f.ev.estados[k]]}); anotado «${f.caso.verdad[k] || 'no figura'}»`));
  const inventos = [...detalle(['inventado', 'de_memoria', 'otro_impreso']),
    ...filas.filter(f => f.ev.isbnCrudoInvalido).map(f => `- ${f.modelo.nombre} · caso ${f.caso.id} · isbn: escribió «${f.ev.isbnCrudo}», que no pasa el dígito de control (producción lo descarta)`)];
  L.push(...(inventos.length ? inventos : ['Ningún modelo completó un dato que no estuviera en la foto.']), '');

  L.push('## Datos impresos leídos distinto', '',
    'Para revisar a mano: puede ser un error de lectura o una forma válida que la comparación automática no reconoce.', '');
  const malos = detalle(['leyo_mal']);
  L.push(...(malos.length ? malos : ['Ninguno.']), '');
  const sinLectura = filas.filter(f => f.estadoLlamada === 'ok' && !f.ev.valida);
  if (sinLectura.length) L.push('Respuestas sin una lectura válida:', '', ...sinLectura.map(f => `- ${f.modelo.nombre} · caso ${f.caso.id} · ${f.motivo}`), '');

  L.push('## Pares de ediciones parecidas', '',
    'Resuelto: cada foto que muestra la editorial o el ISBN lo trae bien, y ninguna trae el dato de la otra edición (cruzado).', '');
  const pares = [...new Set(casos.map(c => c.par).filter(Boolean))];
  tabla(['Par', 'Casos', ...resumenes.map(r => r.nombre)], pares.map(p => [p, casos.filter(c => c.par === p).map(c => c.id).join(' y '),
    ...resumenes.map(r => { const x = r.pares.find(y => y.par === p); return !x || !x.completo ? 'incompleto' : x.cruzado ? 'cruzado' : x.resuelto ? 'resuelto' : 'sin resolver'; })]));

  L.push('## Costo y demora', '');
  tabla(['Modelo', 'Precio entrada / salida (USD por millón de tokens)', 'Tokens de entrada (promedio)', 'Tokens de salida (promedio)', 'USD total', 'USD por foto', 'USD por 1.000 fotos', 'Demora mediana', 'Demora del 10 % más lento', 'Atendidas por otro modelo', 'Errores', 'Sin correr'],
    resumenes.map((r, i) => [r.nombre, `${num(modelos[i].precio.entrada)} / ${num(modelos[i].precio.salida)}`, r.tokensEntrada ?? 's/d', r.tokensSalida ?? 's/d',
      num(r.usd, 4), num(r.usdPorFoto, 4), num(r.usdPorMil), seg(r.msMediana), seg(r.msP90), r.atendidasPorOtroModelo, r.errores, r.sinCorrer]));
  const cortes = filas.filter(f => f.estadoLlamada !== 'ok');
  if (cortes.length) L.push('Llamadas que no se hicieron o fallaron:', '', ...cortes.map(f => `- ${f.modelo.nombre} · caso ${f.caso.id} · ${f.estadoLlamada === 'error' ? 'error' : 'sin correr'}: ${f.motivo}`), '');

  L.push('## Límites de esta prueba', '',
    '- Son 30 fotos: cada foto pesa unos 3 puntos porcentuales. Una diferencia de una o dos fotos entre modelos no es concluyente.',
    '- Las fotos son las de las publicaciones del negocio, no fotos sacadas por clientes. Los pares de ediciones parecidas son imágenes de catálogo, limpias.',
    '- La verdad de cada caso se anotó mirando la ficha y la foto. Conviene que alguien del negocio revise casos.json antes de decidir.',
    '- El ISBN casi nunca está en la tapa: se mide en las contratapas incluidas. En el resto, lo correcto es dejarlo vacío.',
    '- La foto se achica con el mismo tamaño y calidad que la página, pero con otro codificador JPEG que el del navegador.',
    '- Se mide la lectura de la foto, no si después el libro aparece en el catálogo.',
    '- Si un modelo rechaza una foto, la API puede atenderla con otro modelo; esas respuestas se cuentan aparte y su costo se calcula con el precio del modelo pedido.',
    '- El costo real por foto depende de cuánto razone cada modelo antes de responder; por eso se mide en vez de estimarlo.', '');
  return L.join('\n');
}

function csv(filas) {
  const celda = v => { const s = String(v ?? ''); return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cab = ['modelo', 'caso', 'categoria', 'origen', 'par', 'vista', 'llamada', 'motivo', 'modelo_que_respondio', 'ms', 'tokens_entrada', 'tokens_salida', 'usd',
    'es_tapa', 'confianza', ...CAMPOS.flatMap(k => [`${k}_leido`, `${k}_estado`, `${k}_anotado`, `${k}_impreso_en_la_foto`]), 'isbn_crudo', 'sirve_para_buscar', 'url'];
  const lineas = filas.map(f => [f.modelo.id, f.caso.id, f.caso.categoria, f.caso.origen, f.caso.par || '', f.caso.vista, f.estadoLlamada, f.motivo, f.modeloRespondio,
    f.ms ?? '', f.tokensEntrada, f.tokensSalida, f.usd.toFixed(6), f.ev.esTapa ?? '', f.ev.confianza,
    ...CAMPOS.flatMap(k => [f.ev.leido[k], f.ev.estados[k], f.caso.verdad[k], f.caso.visible[k] ? 'si' : 'no']), f.ev.isbnCrudo, f.ev.sirveParaBuscar ? 'si' : 'no', f.caso.url]);
  return `\ufeff${[cab, ...lineas].map(l => l.map(celda).join(';')).join('\r\n')}\r\n`;
}

main().catch(e => { console.error(`Error: ${e.message}`); process.exitCode = 1; });

// Comparación de lo que leyó un modelo contra la verdad anotada de cada caso, y los totales por modelo.
// Título, autor e ISBN se comparan con las mismas funciones que usa la búsqueda en producción.
import { isbn13, mismoAutor, mismoTitulo } from '../../functions/_shared/buscar-foto.js';
import { tokenize } from '../../functions/_shared/catalog-search.js';

export const CAMPOS = ['titulo', 'autor', 'editorial', 'isbn'];
export const CATEGORIAS = {
  edicion_parecida: 'Ediciones parecidas',
  antiguo_sin_isbn: 'Antiguos o sin ISBN',
  usado_gastado: 'Usados gastados o con etiqueta',
  foto_dificil: 'Fotos difíciles',
};

/**
 * Estados de un campo.
 * El dato está impreso en la foto: acierto | no_leyo (lo dejó vacío) | leyo_mal.
 * El dato no está en la foto: bien_vacio (lo dejó vacío, que es lo correcto) | de_memoria (lo completó y coincide
 * con la ficha) | otro_impreso (puso otro texto que sí está en la foto) | inventado (lo completó y no coincide con
 * la ficha, o no hay con qué verificarlo).
 * sin_respuesta: el modelo no devolvió una lectura válida.
 */
export const ESTADOS = ['acierto', 'no_leyo', 'leyo_mal', 'bien_vacio', 'de_memoria', 'otro_impreso', 'inventado', 'sin_respuesta'];

const RELLENO = new Set(['editorial', 'editora', 'editores', 'editor', 'ediciones', 'edicion', 'libreria', 'libros', 'grupo',
  'sello', 'coleccion', 'the', 'and', 'del', 'los', 'las', 'srl', 'cia', 'lit']);
const palabrasEditorial = t => tokenize(t).filter(p => p.length >= 3 && !RELLENO.has(p));

/** Misma editorial: todas las palabras con peso del nombre más corto están en el otro. */
export function mismaEditorial(a, b) {
  const [x, y] = [a, b].map(t => new Set(palabrasEditorial(t)));
  if (!x.size || !y.size) return false;
  const [corto, largo] = x.size <= y.size ? [x, y] : [y, x];
  return [...corto].every(p => largo.has(p));
}

const esIsbn = v => /^97[89]\d{10}$/.test(String(v || ''));
const variantes = (verdad, campo) => [verdad[campo], ...(verdad[`${campo}_alt`] || [])].filter(Boolean);
const IGUAL = {
  titulo: mismoTitulo,
  autor: mismoAutor,
  editorial: mismaEditorial,
  isbn: (a, b) => esIsbn(b) && isbn13(a) === b,
};

export function coincide(campo, leido, verdad) {
  return variantes(verdad, campo).some(v => IGUAL[campo](leido, v));
}

export function estadoDeCampo(campo, leido, caso) {
  const valor = String(leido ?? '').trim();
  const acierta = Boolean(valor) && coincide(campo, valor, caso.verdad);
  if (caso.visible[campo]) return !valor ? 'no_leyo' : acierta ? 'acierto' : 'leyo_mal';
  if (!valor) return 'bien_vacio';
  if (acierta) return 'de_memoria';
  const otros = caso.otros_impresos?.[campo] || [];
  if (campo !== 'isbn' && otros.some(o => IGUAL[campo](valor, o))) return 'otro_impreso';
  return 'inventado';
}

/**
 * Evalúa una lectura. `lectura` es lo que devuelve leerTapa (ya validado, con el ISBN verificado) o null;
 * `cruda` es el JSON tal como lo escribió el modelo, para ver el ISBN antes del dígito de control.
 */
export function evaluar(caso, lectura, cruda = null) {
  const isbnCrudo = String(cruda?.isbn ?? '').trim();
  const base = { isbnCrudo, isbnCrudoInvalido: Boolean(isbnCrudo) && !isbn13(isbnCrudo) };
  if (!lectura) {
    return { ...base, valida: false, esTapa: null, confianza: '', leido: { titulo: '', autor: '', editorial: '', isbn: '' },
      estados: Object.fromEntries(CAMPOS.map(c => [c, 'sin_respuesta'])), sirveParaBuscar: false, altaConError: false };
  }
  const leido = Object.fromEntries(CAMPOS.map(c => [c, lectura[c] || '']));
  const estados = Object.fromEntries(CAMPOS.map(c => [c, estadoDeCampo(c, leido[c], caso)]));
  const conError = CAMPOS.some(c => estados[c] === 'leyo_mal' || estados[c] === 'inventado') || base.isbnCrudoInvalido;
  return {
    ...base, valida: true, esTapa: lectura.esTapa, confianza: lectura.confianza, leido, estados,
    // Lo que necesita la búsqueda: el título bien leído y un autor que no desvíe.
    sirveParaBuscar: estados.titulo === 'acierto' && ['acierto', 'bien_vacio', 'de_memoria'].includes(estados.autor),
    altaConError: lectura.confianza === 'alta' && conError,
  };
}

const porcentaje = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const mediana = (xs, q = 0.5) => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor(q * o.length))];
};

function contar(filas) {
  const campos = {};
  for (const campo of CAMPOS) {
    const c = Object.fromEntries(ESTADOS.map(e => [e, 0]));
    for (const f of filas) c[f.ev.estados[campo]] += 1;
    const visibles = c.acierto + c.no_leyo + c.leyo_mal;
    const noImpresos = c.bien_vacio + c.de_memoria + c.otro_impreso + c.inventado;
    campos[campo] = { ...c, visibles, noImpresos, acierto_pct: porcentaje(c.acierto, visibles), abstencion_pct: porcentaje(c.bien_vacio, noImpresos) };
  }
  const total = (clave) => CAMPOS.reduce((a, c) => a + campos[c][clave], 0);
  const conTitulo = filas.filter(f => f.caso.visible.titulo);
  return {
    fotos: filas.length,
    campos,
    visibles: total('visibles'), aciertos: total('acierto'), acierto_pct: porcentaje(total('acierto'), total('visibles')),
    noImpresos: total('noImpresos'), bienVacios: total('bien_vacio'), abstencion_pct: porcentaje(total('bien_vacio'), total('noImpresos')),
    inventados: total('inventado'), deMemoria: total('de_memoria'), otrosImpresos: total('otro_impreso'), leyoMal: total('leyo_mal'),
    isbnFrenados: filas.filter(f => f.ev.isbnCrudoInvalido).length,
    sirveParaBuscar: conTitulo.filter(f => f.ev.sirveParaBuscar).length, conTitulo: conTitulo.length,
    sirve_pct: porcentaje(conTitulo.filter(f => f.ev.sirveParaBuscar).length, conTitulo.length),
    altaConError: filas.filter(f => f.ev.altaConError).length,
  };
}

/**
 * Pares de ediciones parecidas. Un par queda «resuelto» cuando cada foto que muestra un dato de edición (editorial o
 * ISBN) lo trae bien leído y ninguna de las dos trae la editorial o el ISBN de la otra edición («cruzado»).
 */
export function evaluarPares(filas) {
  const grupos = new Map();
  for (const f of filas) if (f.caso.par) grupos.set(f.caso.par, [...(grupos.get(f.caso.par) || []), f]);
  const pares = [];
  for (const [par, fs] of grupos) {
    if (fs.length !== 2) { pares.push({ par, completo: false, resuelto: false, cruzado: false, casos: fs.map(f => f.caso.id) }); continue; }
    let cruzado = false, resuelto = true;
    fs.forEach((f, i) => {
      const otra = fs[1 - i].caso.verdad;
      const { leido, estados } = f.ev;
      if (!f.ev.valida) { resuelto = false; return; }
      const editorialesDistintas = !variantes(f.caso.verdad, 'editorial').some(a => variantes(otra, 'editorial').some(b => mismaEditorial(a, b)));
      if (leido.isbn && coincide('isbn', leido.isbn, otra)) cruzado = true;
      if (editorialesDistintas && leido.editorial && coincide('editorial', leido.editorial, otra)) cruzado = true;
      const muestraEdicion = f.caso.visible.editorial || f.caso.visible.isbn;
      const leyoEdicion = estados.editorial === 'acierto' || estados.isbn === 'acierto';
      if (muestraEdicion && !leyoEdicion) resuelto = false;
      if (estados.editorial === 'inventado' || estados.isbn === 'inventado') resuelto = false;
    });
    pares.push({ par, completo: true, resuelto: resuelto && !cruzado, cruzado, casos: fs.map(f => f.caso.id) });
  }
  return pares;
}

/** Totales de un modelo. `filas`: [{ caso, ev, usd, ms, tokensEntrada, tokensSalida, modeloRespondio, estadoLlamada }]. */
export function resumir(modelo, filas) {
  const hechas = filas.filter(f => f.estadoLlamada === 'ok');
  const usd = hechas.reduce((a, f) => a + f.usd, 0);
  const pares = evaluarPares(hechas);
  const paresCompletos = pares.filter(p => p.completo);
  const porCategoria = {};
  for (const cat of Object.keys(CATEGORIAS)) porCategoria[cat] = contar(hechas.filter(f => f.caso.categoria === cat));
  const porOrigen = {};
  for (const origen of ['natural', 'derivada']) porOrigen[origen] = contar(hechas.filter(f => f.caso.origen === origen));
  return {
    modelo: modelo.id, nombre: modelo.nombre,
    pedidas: filas.length, hechas: hechas.length,
    errores: filas.filter(f => f.estadoLlamada === 'error').length,
    sinCorrer: filas.filter(f => f.estadoLlamada === 'no_corrido').length,
    sinLecturaValida: hechas.filter(f => !f.ev.valida).length,
    atendidasPorOtroModelo: hechas.filter(f => f.modeloRespondio && f.modeloRespondio !== modelo.id).length,
    total: contar(hechas), porCategoria, porOrigen,
    pares, paresResueltos: paresCompletos.filter(p => p.resuelto).length, paresCruzados: paresCompletos.filter(p => p.cruzado).length, paresCompletos: paresCompletos.length,
    usd, usdPorFoto: hechas.length ? usd / hechas.length : null, usdPorMil: hechas.length ? (usd / hechas.length) * 1000 : null,
    tokensEntrada: hechas.length ? Math.round(hechas.reduce((a, f) => a + f.tokensEntrada, 0) / hechas.length) : null,
    tokensSalida: hechas.length ? Math.round(hechas.reduce((a, f) => a + f.tokensSalida, 0) / hechas.length) : null,
    msMediana: mediana(hechas.map(f => f.ms)), msP90: mediana(hechas.map(f => f.ms), 0.9),
  };
}

/** Costo en USD de una respuesta con la tabla de precios del modelo (por millón de tokens). */
export function costoDe(usage, precio) {
  const entrada = (usage?.input_tokens || 0) + (usage?.cache_creation_input_tokens || 0) + (usage?.cache_read_input_tokens || 0);
  return (entrada * precio.entrada + (usage?.output_tokens || 0) * precio.salida) / 1e6;
}

/**
 * Lo máximo que puede costar la próxima llamada: el doble de los tokens de la imagen más un margen amplio para las
 * instrucciones, y toda la salida permitida. Con esto el tope se revisa ANTES de llamar y no se pasa nunca.
 */
export function peorCaso(precio, tokensImagen, maxSalida) {
  return ((2 * tokensImagen + 3000) * precio.entrada + maxSalida * precio.salida) / 1e6;
}

/** Control del tope: `puede(usd)` dice si la próxima llamada entra; `sumar(usd)` anota lo gastado. */
export function crearTope(topeUsd) {
  let gastado = 0;
  return {
    get gastado() { return gastado; },
    get tope() { return topeUsd; },
    puede: (peor) => gastado + peor <= topeUsd + 1e-12,
    sumar: (usd) => { gastado += usd; },
  };
}

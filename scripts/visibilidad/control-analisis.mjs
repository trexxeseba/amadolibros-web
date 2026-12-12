// Lectura de una respuesta de Claude para el control de las ocho preguntas.
// Funciones puras, sin red: reciben los bloques de contenido de la respuesta
// y dicen si nombra a Amado Libros, con qué datos, qué buscó y qué leyó.

import { DOMINIO } from './medicion.mjs';

// Librerías y tiendas que los asistentes suelen nombrar en estas preguntas
// (lista del diagnóstico del 7 de diciembre de 2026).
export const OTRAS_TIENDAS = Object.freeze([
  ['Puro Verso', /puro\s*verso/i],
  ['Buscalibre', /buscalibre/i],
  ['Mercado Libre', /mercado\s*libre/i],
  ['Escaramuza', /escaramuza/i],
  ['El Yelmo', /yelmo/i],
  ['Psicolibros', /psicolibros/i],
  ['Bookshop', /bookshop/i],
]);

const NOMBRA_AMADO = /amado\s*libros|amadolibros/i;
const WHATSAPP = /0?99[\s.-]?841[\s.-]?325/;
const ENTREGA_HOY = /entrega(?:s)?\s+(?:en\s+el\s+(?:mismo\s+)?d[ií]a|el\s+mismo\s+d[ií]a)|en\s+el\s+d[ií]a\s+en\s+montevideo|mismo\s+d[ií]a/i;

function host(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

const esDeAmado = dominio => dominio === DOMINIO || dominio.endsWith(`.${DOMINIO}`);

function unicos(lista) {
  return [...new Set(lista.filter(Boolean))];
}

export function analizarRespuesta(bloques) {
  const contenido = Array.isArray(bloques) ? bloques : [];
  const textos = [];
  const busquedas = [];
  const leidas = [];
  const citadas = [];

  for (const bloque of contenido) {
    if (bloque?.type === 'text') {
      textos.push(bloque.text || '');
      for (const cita of bloque.citations || []) if (cita?.url) citadas.push(cita.url);
    } else if (bloque?.type === 'server_tool_use' && bloque.name === 'web_search') {
      if (bloque.input?.query) busquedas.push(String(bloque.input.query));
    } else if (bloque?.type === 'web_search_tool_result' && Array.isArray(bloque.content)) {
      // Cuando la búsqueda falla, content es un objeto de error y se saltea.
      for (const resultado of bloque.content) if (resultado?.url) leidas.push(resultado.url);
    }
  }

  const texto = textos.join('');
  const sitiosLeidos = unicos(leidas.map(host));
  const sitiosCitados = unicos(citadas.map(host));
  const primerAmado = texto.search(NOMBRA_AMADO);
  const otras = OTRAS_TIENDAS
    .map(([nombre, patron]) => ({ nombre, posicion: texto.search(patron) }))
    .filter(item => item.posicion !== -1)
    .sort((a, b) => a.posicion - b.posicion);

  return {
    nombraAmado: primerAmado !== -1,
    // Lugar entre las tiendas conocidas, por orden de aparición en el texto.
    lugar: primerAmado === -1 ? null : otras.filter(item => item.posicion < primerAmado).length + 1,
    daWhatsapp: WHATSAPP.test(texto),
    daEntregaEnElDia: primerAmado !== -1 && ENTREGA_HOY.test(texto),
    encontroLaWeb: sitiosLeidos.some(esDeAmado),
    citaLaWeb: sitiosCitados.some(esDeAmado),
    paginasDeAmado: unicos([...leidas, ...citadas].filter(url => esDeAmado(host(url)))),
    otrasTiendas: otras.map(item => item.nombre),
    busquedas,
    sitiosLeidos,
    sitiosCitados,
    texto,
  };
}

export function resumenControl(filas) {
  const medidas = filas.filter(fila => fila.medido);
  const cuenta = campo => medidas.filter(fila => fila[campo]).length;
  const sitios = new Map();
  for (const fila of medidas) {
    for (const sitio of fila.sitiosCitados || []) sitios.set(sitio, (sitios.get(sitio) || 0) + 1);
  }
  return {
    preguntas: filas.length,
    medidas: medidas.length,
    nombraAmado: cuenta('nombraAmado'),
    daWhatsapp: cuenta('daWhatsapp'),
    daEntregaEnElDia: cuenta('daEntregaEnElDia'),
    encontroLaWeb: cuenta('encontroLaWeb'),
    sitiosMasCitados: [...sitios.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)
      .map(([sitio, veces]) => ({ sitio, veces })),
  };
}

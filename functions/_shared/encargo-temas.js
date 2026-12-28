// Libros por encargo con precio y plazo publicados, ordenados por tema: /libros-por-encargo/<tema>.
// Son el camino de enlaces para que un lector, Google o un asistente lleguen a cada ficha sin usar el buscador (Seba, 27/12/2026).
import { ORDER_HUB_PATH } from './order-hub.js';
import { ORIGEN_DIRECTO, resumenDirectos } from './libros-directos.js';
import { fetchVintageIndex } from './vintage-web.js';

export const TEMAS_ENCARGO = new Map([
  ['literatura-ficcion', 'Literatura y ficción'],
  ['infantil-juvenil', 'Infantil y juvenil'],
  ['psicologia', 'Psicología'],
  ['familia-crianza', 'Familia, maternidad y crianza'],
  ['desarrollo-personal', 'Desarrollo personal'],
  ['religion-espiritualidad', 'Religión y espiritualidad'],
  ['esoterismo-tarot', 'Esoterismo y tarot'],
  ['historia', 'Historia'],
  ['filosofia-ciencias-sociales', 'Filosofía y ciencias sociales'],
  ['medicina-salud', 'Medicina y salud'],
  ['educacion', 'Educación'],
  ['derecho', 'Derecho'],
  ['ciencia-tecnologia', 'Ciencia y tecnología'],
  ['naturaleza-animales', 'Naturaleza y animales'],
  ['deportes', 'Deportes'],
  ['negocios-economia', 'Negocios y economía'],
  ['arte-diseno-fotografia', 'Arte, diseño y fotografía'],
  ['comics-manga', 'Cómics y manga'],
  ['cocina-gastronomia', 'Cocina y gastronomía'],
  ['idiomas-aprendizaje', 'Idiomas y aprendizaje'],
  ['juegos-actividades', 'Juegos y actividades'],
]);
export const temaEncargoPath = (tema, page = 1) => `${ORDER_HUB_PATH}/${tema}${page > 1 ? `?page=${page}` : ''}`;
/** El tema dentro de una frase: «libros de …». */
export const temaFrase = tema => (tema === 'infantil-juvenil' ? 'literatura infantil y juvenil' : String(TEMAS_ENCARGO.get(tema) || '').toLocaleLowerCase('es'));
export const enTema = (libro, tema) => (libro?.categorias || []).some(ruta => ruta[0] === tema);

/** Los que ya están en memoria (los otros se piden a D1 por página), solo con precio. */
export async function encargoEnMemoria(ctx) {
  return (await fetchVintageIndex(ctx)).filter(b => b.origen_web !== ORIGEN_DIRECTO && Number(b.price) > 0);
}

/** [{id, name, count}] de los temas con libros con precio, del más grande al más chico. */
export async function temasConPrecio(ctx) {
  const [resumen, memoria] = await Promise.all([resumenDirectos(ctx), encargoEnMemoria(ctx)]);
  return [...TEMAS_ENCARGO].map(([id, name]) => ({ id, name, count: (resumen.temas[id] || 0) + memoria.filter(b => enTema(b, id)).length }))
    .filter(t => t.count > 0).sort((a, b) => b.count - a.count);
}

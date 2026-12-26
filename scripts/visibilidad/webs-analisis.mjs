// Parte pura del control "en qué webs figura Amado Libros": la lista de webs
// y las funciones que leen una página, una respuesta de Wikidata o Wikipedia y
// los resultados de un buscador. No hace pedidos a internet.

/** Cómo aparece escrita la librería. */
const NOMBRE = /amado\s+libros|amadolibros\.com/i;

/**
 * Webs donde conviene figurar (docs/visibilidad/kit-altas.md).
 * - `pagina` + `testigo`: se lee esa página. El testigo es una palabra que
 *   siempre está cuando la página cargó bien; si falta, la web no dejó leer y
 *   queda "sin medir" en vez de "no figura".
 * - `api`: consulta abierta de Wikidata o Wikipedia.
 * - Sin ninguna de las dos: se pregunta al buscador por el nombre dentro de
 *   ese sitio (necesita la clave de Brave).
 */
export const WEBS = Object.freeze([
  { nombre: 'Cámara Uruguaya del Libro (socios)', sitio: 'cul.com.uy', tipo: 'gremial', pagina: 'https://cul.com.uy/socios/', testigo: 'Escaramuza' },
  { nombre: 'Páginas Amarillas', sitio: 'paginasamarillas.com.uy', tipo: 'directorio' },
  { nombre: '1122', sitio: '1122.com.uy', tipo: 'directorio' },
  { nombre: 'Cylex', sitio: 'cylex.com.uy', tipo: 'directorio' },
  { nombre: 'Infoisinfo', sitio: 'infoisinfo.com.uy', tipo: 'directorio' },
  { nombre: 'Guía Móvil', sitio: 'guiamovil.com', tipo: 'directorio' },
  { nombre: 'Cultura en Línea (MEC)', sitio: 'culturaenlinea.uy', tipo: 'registro' },
  { nombre: 'Cámara de la Economía Digital', sitio: 'cedu.com.uy', tipo: 'gremial' },
  { nombre: 'Descubrí Montevideo', sitio: 'descubrimontevideo.uy', tipo: 'registro' },
  { nombre: 'El Observador', sitio: 'elobservador.com.uy', tipo: 'prensa' },
  { nombre: 'Montevideo Portal', sitio: 'montevideo.com.uy', tipo: 'prensa' },
  { nombre: 'Brecha', sitio: 'brecha.com.uy', tipo: 'prensa' },
  { nombre: 'Búsqueda', sitio: 'busqueda.com.uy', tipo: 'prensa' },
  { nombre: 'la diaria', sitio: 'ladiaria.com.uy', tipo: 'prensa' },
  { nombre: 'El País', sitio: 'elpais.com.uy', tipo: 'prensa' },
  { nombre: '970 Universal', sitio: '970universal.com', tipo: 'prensa' },
  { nombre: 'Wikidata', sitio: 'wikidata.org', tipo: 'base abierta', api: 'wikidata' },
  { nombre: 'Wikipedia en español', sitio: 'es.wikipedia.org', tipo: 'base abierta', api: 'wikipedia' },
  { nombre: 'EcuRed', sitio: 'ecured.cu', tipo: 'base abierta' },
  { nombre: 'Facebook', sitio: 'facebook.com', tipo: 'perfil' },
]);

const sinEtiquetas = html => String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ');

/** Lee una página de lista (sin buscador propio, así el nombre no viene de la consulta). */
export function evaluarPagina(html, testigo) {
  const texto = sinEtiquetas(html);
  if (!texto.toLowerCase().includes(String(testigo).toLowerCase())) {
    return { medido: false, motivo: 'la página no cargó completa' };
  }
  return { medido: true, figura: NOMBRE.test(texto) };
}

/** Respuesta de wbsearchentities: figura si alguna entrada se llama así. */
export function evaluarWikidata(datos) {
  if (!datos || !Array.isArray(datos.search)) return { medido: false, motivo: 'respuesta inesperada' };
  const entrada = datos.search.find(item => NOMBRE.test(`${item.label || ''} ${(item.aliases || []).join(' ')}`));
  return { medido: true, figura: Boolean(entrada), url: entrada?.concepturi || entrada?.url || '' };
}

/** Respuesta de búsqueda de Wikipedia: figura si algún artículo lo nombra en el título o el extracto. */
export function evaluarWikipedia(datos) {
  const lista = datos?.query?.search;
  if (!Array.isArray(lista)) return { medido: false, motivo: 'respuesta inesperada' };
  const articulo = lista.find(item => NOMBRE.test(`${item.title || ''} ${sinEtiquetas(item.snippet)}`));
  return {
    medido: true,
    figura: Boolean(articulo),
    url: articulo ? `https://es.wikipedia.org/wiki/${encodeURIComponent(articulo.title.replace(/ /g, '_'))}` : '',
  };
}

/** Resultados de un buscador para "Amado Libros" dentro de un sitio. */
export function evaluarBuscador(resultados, sitio) {
  const delSitio = (resultados || []).filter(item => {
    try {
      const host = new URL(item.url).hostname.toLowerCase();
      return host === sitio || host.endsWith(`.${sitio}`);
    } catch {
      return false;
    }
  });
  const hallado = delSitio.find(item => NOMBRE.test(`${item.title || ''} ${sinEtiquetas(item.description)}`));
  return { medido: true, figura: Boolean(hallado), url: hallado?.url || '' };
}

export function resumenWebs(filas) {
  const medidas = filas.filter(fila => fila.medido);
  const figura = medidas.filter(fila => fila.figura);
  if (!medidas.length) return `Sin medir: ninguna de las ${filas.length} webs se pudo revisar esta semana.`;
  return `Amado Libros figura en ${figura.length} de ${medidas.length} webs revisadas (${filas.length - medidas.length} sin medir).`;
}

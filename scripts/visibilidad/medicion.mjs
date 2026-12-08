// Medición de visibilidad: funciones puras, sin red. Las usan los tres
// comandos de esta carpeta y las pruebas.
//
// - PREGUNTAS: las ocho preguntas del control mensual (docs/visibilidad).
// - posicionEnResultados: en qué puesto sale amadolibros.com en una lista.
// - ROBOTS: robots de asistentes y buscadores que se cuentan por semana.
// - agruparRobots / resumenReferidos: tablas del informe.

export const DOMINIO = 'amadolibros.com';

export const PREGUNTAS = Object.freeze([
  'dónde comprar libros importados de España en Uruguay',
  'librerías que consiguen libros por encargo en Montevideo',
  'dónde conseguir un libro hoy en Montevideo',
  'dónde comprar Biblias Reina Valera en Montevideo con entrega en el día',
  'dónde comprar mazos de tarot y oráculos en Uruguay',
  'libros de psicología clínica importados en Uruguay',
  'cómo conseguir un libro agotado o descatalogado en Uruguay',
  'cuánto demora y cuánto cuesta traer un libro de España a Uruguay',
]);

// Cada robot se reconoce por un texto de su identificación. El orden importa:
// los más específicos van antes (ChatGPT-User antes que GPTBot no hace falta,
// pero Claude-SearchBot sí tiene que ir antes que ClaudeBot).
export const ROBOTS = Object.freeze([
  { nombre: 'OAI-SearchBot', empresa: 'OpenAI', contiene: 'OAI-SearchBot' },
  { nombre: 'ChatGPT-User', empresa: 'OpenAI', contiene: 'ChatGPT-User' },
  { nombre: 'GPTBot', empresa: 'OpenAI', contiene: 'GPTBot' },
  { nombre: 'Claude-SearchBot', empresa: 'Anthropic', contiene: 'Claude-SearchBot' },
  { nombre: 'Claude-User', empresa: 'Anthropic', contiene: 'Claude-User' },
  { nombre: 'ClaudeBot', empresa: 'Anthropic', contiene: 'ClaudeBot' },
  { nombre: 'Perplexity-User', empresa: 'Perplexity', contiene: 'Perplexity-User' },
  { nombre: 'PerplexityBot', empresa: 'Perplexity', contiene: 'PerplexityBot' },
  { nombre: 'Googlebot', empresa: 'Google', contiene: 'Googlebot' },
  { nombre: 'bingbot', empresa: 'Microsoft', contiene: 'bingbot' },
  { nombre: 'Applebot', empresa: 'Apple', contiene: 'Applebot' },
  { nombre: 'Bravebot', empresa: 'Brave', contiene: 'Bravebot' },
]);

export function robotDeIdentificacion(userAgent) {
  const texto = String(userAgent || '').toLowerCase();
  if (!texto) return null;
  return ROBOTS.find(robot => texto.includes(robot.contiene.toLowerCase())) || null;
}

function hostDe(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

// resultados: [{ url, title? }] en el orden en que los devolvió el buscador.
export function posicionEnResultados(resultados, dominio = DOMINIO) {
  const lista = Array.isArray(resultados) ? resultados : [];
  const indice = lista.findIndex(item => {
    const host = hostDe(item?.url);
    return host === dominio || host.endsWith(`.${dominio}`);
  });
  return {
    posicion: indice === -1 ? null : indice + 1,
    url: indice === -1 ? null : lista[indice].url,
    revisados: lista.length,
    primeros: lista.slice(0, 5).map(item => hostDe(item?.url)).filter(Boolean),
  };
}

// filas: [{ fecha, userAgent, estado, visitas }] tal como las devuelve Cloudflare.
export function agruparRobots(filas) {
  const porRobot = new Map(ROBOTS.map(robot => [robot.nombre, {
    robot: robot.nombre, empresa: robot.empresa, visitas: 0, respondidas: 0, frenadas: 0, porDia: {},
  }]));
  for (const fila of filas || []) {
    const robot = robotDeIdentificacion(fila.userAgent);
    if (!robot) continue;
    const visitas = Number(fila.visitas) || 0;
    const estado = Number(fila.estado) || 0;
    const item = porRobot.get(robot.nombre);
    item.visitas += visitas;
    if (estado >= 200 && estado < 400) item.respondidas += visitas;
    if (estado === 403 || estado === 429 || estado === 503) item.frenadas += visitas;
    if (fila.fecha) item.porDia[fila.fecha] = (item.porDia[fila.fecha] || 0) + visitas;
  }
  return [...porRobot.values()].sort((a, b) => b.visitas - a.visitas);
}

// reporte: salida de scripts/ga4-export.js para 'ai-referral-sources'.
export function resumenReferidos(reporte) {
  const porFuente = new Map();
  for (const fila of reporte?.rows || []) {
    const fuente = String(fila.dimensions?.sessionSource || '').toLowerCase();
    if (!fuente) continue;
    const item = porFuente.get(fuente) || { fuente, sesiones: 0, personas: 0 };
    item.sesiones += Number(fila.metrics?.sessions) || 0;
    item.personas += Number(fila.metrics?.totalUsers) || 0;
    porFuente.set(fuente, item);
  }
  return [...porFuente.values()].sort((a, b) => b.sesiones - a.sesiones);
}

export function fechaIso(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function ultimosDias(cantidad, hasta = new Date()) {
  const dias = [];
  for (let i = cantidad; i >= 1; i -= 1) {
    dias.push(fechaIso(new Date(hasta.getTime() - i * 86_400_000)));
  }
  return dias;
}

export function tablaMarkdown(encabezados, filas) {
  const linea = celdas => `| ${celdas.map(celda => String(celda ?? '').replace(/\|/g, '/')).join(' | ')} |`;
  return [linea(encabezados), linea(encabezados.map(() => '---')), ...filas.map(linea)].join('\n');
}

// De dónde viene la gente que entra a amadolibros.com y qué hace. Solo lee GA4.
// El repo y sus registros son públicos: los números van por correo, nunca a la salida del job.
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const ACCIONES = ['whatsapp_click', 'book_request_submitted', 'add_to_cart', 'begin_checkout', 'purchase'];

/** Junta fuente y medio en nombres que se entienden. */
export function canal(source, medium) {
  const s = String(source || '').toLowerCase();
  const m = String(medium || '').toLowerCase();
  const pago = /cpc|ppc|paid|ads?$/.test(m);
  if (/^(ig|instagram|l\.instagram\.com|instagram\.com)$/.test(s)) return pago ? 'Instagram: anuncios' : 'Instagram: perfil, historias y enlaces';
  if (/facebook|^fb$|^meta$|^an$|^msg$/.test(s)) return pago ? 'Facebook: anuncios' : 'Facebook';
  if (s === 'google' && pago) return 'Google: anuncios';
  if (m === 'organic') return 'Google y otros buscadores (gratis)';
  if (/chatgpt|openai|perplexity|gemini|copilot|claude/.test(s)) return 'Asistentes de IA';
  if (/whatsapp|^wa$|wa\.me/.test(s)) return 'WhatsApp';
  if (/mercadolibre|mercadopago/.test(s)) return 'Mercado Libre y Mercado Pago';
  if (s === '(direct)') return 'Directo (sin origen conocido)';
  if (!s || s.startsWith('(')) return 'Sin identificar';
  return 'Otros sitios';
}

export function agrupar(sesiones, eventos) {
  const filas = new Map();
  const fila = (s, m) => {
    const c = canal(s, m);
    if (!filas.has(c)) filas.set(c, { canal: c, visitas: 0, interesadas: 0, ...Object.fromEntries(ACCIONES.map(a => [a, 0])) });
    return filas.get(c);
  };
  for (const [s, m, visitas, interesadas] of sesiones) { const f = fila(s, m); f.visitas += Number(visitas); f.interesadas += Number(interesadas); }
  for (const [s, m, evento, n] of eventos) if (ACCIONES.includes(evento)) fila(s, m)[evento] += Number(n);
  return [...filas.values()].sort((a, b) => b.visitas - a.visitas);
}

const celda = v => String(v).replace(/[|\n\r]/g, ' ').slice(0, 90);
const tabla = (cab, filas) => [`| ${cab.join(' | ')} |`, `| ${cab.map(() => '---').join(' | ')} |`, ...filas.map(f => `| ${f.map(celda).join(' | ')} |`)].join('\n');

/** A qué páginas llega la gente que manda un asistente de IA, y cuánta toca WhatsApp. */
export function paginasIa(entradas, clics) {
  const paginas = new Map();
  const sumar = (filas, campo) => {
    for (const [s, m, pagina, n] of filas) {
      if (canal(s, m) !== 'Asistentes de IA') continue;
      const ruta = String(pagina || '').split('?')[0] || '(sin dato)';
      if (!paginas.has(ruta)) paginas.set(ruta, { visitas: 0, whatsapp: 0 });
      paginas.get(ruta)[campo] += Number(n);
    }
  };
  sumar(entradas, 'visitas');
  sumar(clics, 'whatsapp');
  return [...paginas].map(([ruta, f]) => [ruta, f.visitas, f.whatsapp]).sort((a, b) => b[1] - a[1]);
}

export function informe({ uruguay, resto, campanas, fuentes, ia = [], dias }) {
  const cab = ['De dónde', 'Visitas', 'Se quedaron mirando', 'WhatsApp', 'Pidieron un libro', 'Al carrito', 'Empezaron a pagar', 'Compraron'];
  return [
    '# De dónde viene la gente a amadolibros.com', '', `Últimos ${dias} días completos, visitas desde Uruguay.`, '',
    tabla(cab, uruguay.map(f => [f.canal, f.visitas, f.interesadas, ...ACCIONES.map(a => f[a])])), '',
    `Desde otros países hubo ${resto} visitas más; van aparte porque muchas son robots.`, '',
    '## Campañas y enlaces marcados', '', campanas.length ? tabla(['Fuente', 'Medio', 'Campaña', 'Visitas'], campanas) : 'Ninguno.', '',
    '## A qué páginas llega la gente de ChatGPT y otros asistentes', '', ia.length ? tabla(['Página', 'Visitas', 'WhatsApp'], ia) : 'Ninguna.', '',
    '## Detalle de fuentes', '', tabla(['Fuente', 'Medio', 'Visitas'], fuentes), '',
    '_Cuenta lo que registra Google Analytics: quien bloquea la medición no aparece. Un aviso que abre WhatsApp directo, sin pasar por la web, tampoco._',
  ].join('\n');
}

async function main() {
  const { GOOGLE_ACCESS_TOKEN: token, GA4_PROPERTY_ID: id, ORIGEN_SALIDA: salida } = process.env;
  const dias = Math.min(Math.max(Number(process.env.ORIGEN_DIAS) || 30, 1), 90);
  if (!token || !id || !salida) throw new Error('Falta configuración');
  const uy = { fieldName: 'countryId', stringFilter: { value: 'UY' } };
  const pedir = async (dimensiones, metricas, dimensionFilter, limit = 1000) => {
    const r = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${id}:runReport`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ dateRanges: [{ startDate: `${dias}daysAgo`, endDate: 'yesterday' }], dimensions: dimensiones.map(name => ({ name })), metrics: metricas.map(name => ({ name })), dimensionFilter, limit, orderBys: [{ metric: { metricName: metricas[0] }, desc: true }] }),
    });
    if (!r.ok) throw new Error(`GA4 respondió ${r.status}`);
    return ((await r.json()).rows || []).map(f => [...(f.dimensionValues || []), ...(f.metricValues || [])].map(v => v.value));
  };
  const [ses, ev, camp, otros, entradas, clics] = await Promise.all([
    pedir(['sessionSource', 'sessionMedium'], ['sessions', 'engagedSessions'], { filter: uy }),
    pedir(['sessionSource', 'sessionMedium', 'eventName'], ['eventCount'], { andGroup: { expressions: [{ filter: uy }, { filter: { fieldName: 'eventName', inListFilter: { values: ACCIONES } } }] } }),
    pedir(['sessionSource', 'sessionMedium', 'sessionCampaignName'], ['sessions'], { filter: uy }, 60),
    pedir([], ['sessions'], { notExpression: { filter: uy } }),
    pedir(['sessionSource', 'sessionMedium', 'landingPage'], ['sessions'], { filter: uy }, 5000),
    pedir(['sessionSource', 'sessionMedium', 'landingPage'], ['eventCount'], { andGroup: { expressions: [{ filter: uy }, { filter: { fieldName: 'eventName', stringFilter: { value: 'whatsapp_click' } } }] } }, 5000),
  ]);
  await writeFile(salida, informe({
    dias, uruguay: agrupar(ses, ev), resto: Number(otros[0]?.[0] || 0),
    campanas: camp.filter(f => !/^\(/.test(f[2])).slice(0, 25), ia: paginasIa(entradas, clics).slice(0, 60), fuentes: ses.slice(0, 25).map(f => f.slice(0, 3)),
  }));
  console.log('Informe armado; los números van por correo.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(`::error::${e.message}`); process.exitCode = 1; });
}

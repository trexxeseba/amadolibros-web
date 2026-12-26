#!/usr/bin/env node
/**
 * Buscador de ejemplares en el exterior para los pedidos de libros de la web.
 *
 * Toma los pedidos de libros con contacto que todavía no se buscaron (de los
 * últimos 7 días), le pide a Claude con búsqueda web que identifique el libro
 * y encuentre ejemplares a la venta (IberLibro, Todocolección, Mercado Libre
 * Argentina, Casa del Libro, Wallapop...) y guarda el resultado en
 * book_request_scouts. El equipo lo ve en /panel/busquedas y, si le sirve, le
 * manda al cliente la página /opciones/<token> (sin tienda ni precio de origen).
 *
 * A Claude solo va lo que el cliente escribió sobre el libro (título, autor o
 * ISBN, formato, idioma): nunca su nombre ni su contacto. El repo es público:
 * el log no muestra pedidos.
 *
 *   ANTHROPIC_API_KEY=... CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... \
 *     node scripts/ops/buscador-exterior.mjs
 *
 * Trabas de gasto (ver planificar()):
 *   - BUSCADOR_TOPE: pedidos por corrida (por defecto 5).
 *   - BUSCADOR_DIARIO: búsquedas con Claude en 24 horas (por defecto 30). Al
 *     llegar, no busca más hasta que pase el día.
 *   - Un mismo WhatsApp o correo dispara como mucho 3 búsquedas por semana.
 *   - Un libro ya buscado en los últimos 30 días no se vuelve a buscar: se
 *     copia el resultado (gratis).
 *   - Además, /api/book-request acepta 5 pedidos cada 10 minutos por IP.
 *
 * Variables: BUSCADOR_MODELO (por defecto claude-opus-5-5), BUSCADOR_TOPE,
 * BUSCADOR_DIARIO.
 */
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { query } from '../reports/weekly/fetch-d1.mjs';
import { esListado, HERRAMIENTAS, parseScout, pedidoTexto, planificar as planificarBase, SISTEMA } from '../../functions/_shared/buscador-ia.js';

const MODELO = process.env.BUSCADOR_MODELO || 'claude-opus-5-5';
const TOPE = Math.max(1, Math.min(20, Number(process.env.BUSCADOR_TOPE) || 5));
const DIARIO = Math.max(1, Math.min(200, Number(process.env.BUSCADOR_DIARIO) || 30));
const POR_CONTACTO = 3; // búsquedas por WhatsApp o correo en 7 días
const COPIA = 'copia'; // prefijo del modelo en resultados copiados: no gastaron
const REANUDACIONES = 4;
export { esListado, HERRAMIENTAS, parseScout, pedidoTexto, SISTEMA };

export function planificar({ tope = TOPE, diario = DIARIO, porContacto = POR_CONTACTO, ...resto }) {
  return planificarBase({ tope, diario, porContacto, ...resto });
}

/** Literal SQL seguro para cualquier texto: hexadecimal, sin comillas que escapar. */
export function sqlTexto(value) {
  if (value === null || value === undefined) return 'NULL';
  return `CAST(X'${Buffer.from(String(value), 'utf8').toString('hex')}' AS TEXT)`;
}

export function nuevoToken() {
  return randomBytes(18).toString('base64url');
}

export function sqlGuardar({ requestId, token, status, resultado, modelo, ahora = new Date() }) {
  return `INSERT OR IGNORE INTO book_request_scouts
    (request_id, token, status, identified_json, options_json, model, created_at)
    VALUES (${sqlTexto(requestId)}, ${sqlTexto(token)}, ${sqlTexto(status)},
      ${sqlTexto(JSON.stringify(resultado?.identified || {}))}, ${sqlTexto(JSON.stringify(resultado?.options || []))},
      ${sqlTexto(modelo)}, ${sqlTexto(ahora.toISOString())})`;
}

export function sqlPendientes(ahora = new Date(), tope = TOPE) {
  const desde = new Date(ahora.getTime() - 7 * 86400000).toISOString();
  // Lo que se está buscando en vivo no se repite; si en 15 minutos no quedó
  // guardado (el cliente cerró la página), lo busca este.
  const enVivo = new Date(ahora.getTime() - 15 * 60000).toISOString();
  // Trae de más: planificar() descarta por tope diario, contacto y repetidos.
  return `SELECT r.id, r.query, r.author_isbn, r.format, r.language, c.contact_value
    FROM book_requests r
    JOIN book_request_contacts c ON c.request_id = r.id
    LEFT JOIN book_request_scouts s ON s.request_id = r.id
    WHERE s.request_id IS NULL AND r.status IN ('received','in_progress')
      AND r.request_type NOT LIKE 'exterior-%' AND r.request_type <> 'digital'
      AND r.created_at >= ${sqlTexto(desde)}
      AND NOT EXISTS (SELECT 1 FROM book_request_live l
        WHERE l.request_id = r.id AND l.started_at >= ${sqlTexto(enVivo)})
    ORDER BY r.created_at ASC LIMIT ${Number(tope) * 10}`;
}

/** Búsquedas de los últimos 30 días: para el tope diario, por contacto y para copiar. */
export function sqlRecientes(ahora = new Date()) {
  const desde = new Date(ahora.getTime() - 30 * 86400000).toISOString();
  return `SELECT s.created_at, s.status, s.identified_json, s.options_json, s.model,
      r.query, r.author_isbn, c.contact_value
    FROM book_request_scouts s
    JOIN book_requests r ON r.id = s.request_id
    LEFT JOIN book_request_contacts c ON c.request_id = s.request_id
    WHERE s.created_at >= ${sqlTexto(desde)}
    UNION ALL
    SELECT l.started_at, 'en_curso', NULL, NULL, 'vivo', r.query, r.author_isbn, c.contact_value
    FROM book_request_live l
    JOIN book_requests r ON r.id = l.request_id
    LEFT JOIN book_request_contacts c ON c.request_id = l.request_id
    LEFT JOIN book_request_scouts s ON s.request_id = l.request_id
    WHERE s.request_id IS NULL AND l.started_at >= ${sqlTexto(desde)}
    ORDER BY 1 DESC`;
}

/** Guarda para otro pedido el resultado de una búsqueda previa del mismo libro. */
export function sqlCopiar({ requestId, token, previo, ahora = new Date() }) {
  const modelo = String(previo.model || '').startsWith(COPIA) ? previo.model : `${COPIA}:${previo.model || ''}`;
  return `INSERT OR IGNORE INTO book_request_scouts
    (request_id, token, status, identified_json, options_json, model, created_at)
    VALUES (${sqlTexto(requestId)}, ${sqlTexto(token)}, ${sqlTexto(previo.status)},
      ${sqlTexto(previo.identified_json || '{}')}, ${sqlTexto(previo.options_json || '[]')},
      ${sqlTexto(modelo)}, ${sqlTexto(ahora.toISOString())})`;
}

export async function buscar(client, row) {
  const messages = [{ role: 'user', content: pedidoTexto(row) }];
  const bloques = [];
  let respuesta;
  for (let intento = 0; intento <= REANUDACIONES; intento += 1) {
    respuesta = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 16000,
      // Si el modelo declina, la API reintenta sola en otro modelo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: SISTEMA,
      tools: HERRAMIENTAS,
      messages,
    });
    bloques.push(...respuesta.content);
    if (respuesta.stop_reason !== 'pause_turn') break;
    // Turno en pausa: se devuelve tal cual y el servidor sigue donde quedó.
    messages.push({ role: 'assistant', content: respuesta.content });
  }
  if (respuesta.stop_reason === 'refusal') throw new Error('el modelo no respondió');
  if (respuesta.stop_reason === 'pause_turn') throw new Error('la búsqueda quedó en pausa');
  // El JSON final está en la última respuesta; lo anterior son búsquedas.
  return { resultado: parseScout(respuesta.content), modelo: respuesta.model, bloques };
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) { console.log('Sin clave de la API de Claude: no se busca nada.'); return; }
  const pendientes = await query(sqlPendientes());
  if (!pendientes.length) { console.log('Sin pedidos para buscar.'); return; }
  const plan = planificar({ pendientes, recientes: await query(sqlRecientes()) });
  for (const { row, previo } of plan.copiar) {
    await query(sqlCopiar({ requestId: row.id, token: nuevoToken(), previo }));
  }
  if (plan.copiar.length) console.log(`Copiados de búsquedas previas: ${plan.copiar.length}.`);
  if (plan.topeDiario) console.log(`Tope diario alcanzado (${DIARIO} búsquedas en 24 horas): sigue en la próxima.`);
  if (plan.esperan) console.log(`Quedan esperando por los topes: ${plan.esperan}.`);
  if (!plan.buscar.length) return;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  let encontrados = 0;
  for (const row of plan.buscar) {
    let status = 'error';
    let resultado = null;
    let modelo = MODELO;
    try {
      ({ resultado, modelo } = await buscar(client, row));
      status = resultado?.options?.length ? 'found' : 'not_found';
    } catch (error) {
      console.log('buscador: un pedido falló:', String(error?.name || 'Error'));
    }
    await query(sqlGuardar({ requestId: row.id, token: nuevoToken(), status, resultado, modelo }));
    if (status === 'found') encontrados += 1;
  }
  console.log(`Buscados ${plan.buscar.length} pedidos; con opciones: ${encontrados}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(error => {
    console.error('buscador-exterior:', error?.message?.startsWith('Command failed') ? 'falló el acceso a D1' : error?.message || 'error');
    process.exit(1);
  });
}

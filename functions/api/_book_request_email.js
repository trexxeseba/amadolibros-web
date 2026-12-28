import { WHATSAPP_NUMBER } from '../../shared/whatsapp-messages.js';
import { CONFIRMATION_TIME_TEXT, SERVICES } from '../../shared/book-request-copy.js';
import { BRAND } from '../_shared/brand.js';

const ENDPOINT = 'https://api.resend.com/emails';
const SITE = 'https://www.amadolibros.com';
const WHATSAPP_DISPLAY = '099 841 325';

const clean = value => typeof value === 'string' ? value.trim() : '';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const EXTERIOR_LABELS = Object.freeze({
  'exterior-revistas': 'Revistas, diarios y papel antiguo',
  'exterior-joyas': 'Joyas y accesorios',
  'exterior-antiguedades': 'Antigüedades y colección',
  'exterior-arte': 'Arte, láminas y fotografía',
  'exterior-musica': 'Discos y música',
  'exterior-moda': 'Moda y objetos de diseño',
  'exterior-otro': 'Otro artículo',
});

const BUTTON = 'display:inline-block;padding:12px 18px;margin:0 8px 8px 0;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold';

/** Número para wa.me a partir de lo que escribió el cliente. Un fijo no tiene WhatsApp. */
export function whatsappDigits(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (/^0?9\d{7}$/.test(digits)) return `598${digits.replace(/^0/, '')}`;
  if (/^[24]\d{7}$/.test(digits) || /^(00)?598[24]\d{7}$/.test(digits)) return null;
  if (/^00\d{8,15}$/.test(digits)) return digits.slice(2);
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

function greeting(name) {
  return name ? `Hola ${name}` : 'Hola';
}

function teamLinks({ value, code, exterior }) {
  const contact = value.reply_contact;
  const links = [];
  const wa = contact.type === 'whatsapp' ? whatsappDigits(contact.value) : null;
  if (wa) {
    const message = `${greeting(value.contact_name)}, te escribimos de Amado Libros por tu búsqueda de "${value.query}" (código ${code}).`;
    links.push({ label: 'Responder por WhatsApp', url: `https://wa.me/${wa}?text=${encodeURIComponent(message)}`, color: '#1a7a48' });
  }
  const terms = [value.query, value.author_isbn].filter(Boolean).join(' ');
  if (!exterior) links.push({ label: 'Buscar en el catálogo', url: `${SITE}/catalogo?q=${encodeURIComponent(value.query)}`, color: '#b4442a' });
  links.push({ label: 'Buscar en Google', url: `https://www.google.com/search?q=${encodeURIComponent(terms)}`, color: '#444' });
  return links;
}

/** Aviso al equipo. Formato e idioma solo aparecen cuando el cliente los eligió. */
export function buildBookRequestEmail({ value, code }) {
  const contact = value.reply_contact;
  const exterior = EXTERIOR_LABELS[value.request_type];
  const title = exterior ? 'Nuevo encargo del exterior' : 'Nueva búsqueda de libro';
  const rows = [
    ['Nombre', value.contact_name], ['Código', code],
    ...(exterior ? [['Rubro', exterior], ['Artículo', value.query]] : [['Libro o búsqueda', value.query]]),
    [exterior ? 'Marca, autor o referencia' : 'Autor, editorial o ISBN', value.author_isbn], ['Formato', value.format],
    ['Idioma', value.language],
    ['Presupuesto UYU', value.budget_uyu === null ? '' : value.budget_uyu],
    ['Otros datos', value.details],
    [contact.type === 'email' ? 'Responder por correo' : 'Responder por WhatsApp', contact.value],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  const links = teamLinks({ value, code, exterior });
  return {
    subject: [value.urgent ? 'URGENTE' : '', title, exterior, value.contact_name, code].filter(Boolean).join(' · '),
    text: [
      'Solicitud recibida desde la web de Amado Libros.',
      ...rows.map(([label, value]) => `${label}: ${value}`),
      '',
      ...links.map(link => `${link.label}: ${link.url}`),
    ].join('\n'),
    html: `<h1>${title}</h1><p>Solicitud recibida desde la web de Amado Libros.</p>` +
      `<dl>${rows.map(([label, value]) => `<dt><strong>${escape(label)}</strong></dt><dd>${escape(value)}</dd>`).join('')}</dl>` +
      `<p>${links.map(link => `<a href="${escape(link.url)}" style="${BUTTON};background:${link.color}">${escape(link.label)}</a>`).join('')}</p>`,
    ...(contact.type === 'email' ? { reply_to: contact.value } : {}),
  };
}

/** Copia para el cliente que dejó su correo: qué pidió, cuándo respondemos y qué más hacemos. */
export function buildCustomerConfirmationEmail({ value, code }) {
  const exterior = EXTERIOR_LABELS[value.request_type];
  const heading = exterior ? 'Recibimos tu encargo' : 'Recibimos tu búsqueda';
  const hello = `${greeting(value.contact_name)}, gracias por escribirnos.`;
  const intro = exterior
    ? 'Ya tenemos tu encargo y lo estamos cotizando.'
    : 'Ya tenemos tu búsqueda y una persona de nuestro equipo la está revisando.';
  const promise = 'Antes de que decidas reservar te confirmamos la edición, el estado, el precio y el plazo estimado.';
  const rows = [
    ['Código', code],
    [exterior ? 'Artículo' : 'Libro o búsqueda', value.query],
    [exterior ? 'Marca, autor o referencia' : 'Autor, editorial o ISBN', value.author_isbn],
    ['Otros datos', value.urgent ? 'Pedido urgente' : value.details],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  const waLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hola, les escribo por mi búsqueda ${code}.`)}`;
  const help = `Si querés sumar un dato o una foto de la tapa, respondé este correo o escribinos por WhatsApp al ${WHATSAPP_DISPLAY} con tu código.`;
  return {
    subject: `${heading} · ${code}`,
    text: [
      heading, '', hello, intro, '',
      ...rows.map(([label, value]) => `${label}: ${value}`), '',
      CONFIRMATION_TIME_TEXT, promise, '',
      help, `WhatsApp: ${waLink}`, '',
      'Todo lo que hacemos en Amado Libros:',
      ...SERVICES.map(service => `- ${service.title}: ${service.text} ${service.url}`),
    ].join('\n'),
    html: customerHtml({ heading, hello, intro, rows, promise, help, waLink }),
  };
}

// Tablas y estilos en línea: es lo que respetan Gmail, Outlook y los correos de celular.
function customerHtml({ heading, hello, intro, rows, promise, help, waLink }) {
  const ink = '#1F1B18', soft = '#5A524B', line = '#E4DCCF', paper = '#FAF6EF', action = '#B4442A';
  const serif = "Georgia,'Times New Roman',serif";
  const summary = rows.map(([label, value]) => `<tr>
      <td style="padding:6px 12px 6px 0;color:${soft};font-size:13px;vertical-align:top;white-space:nowrap">${escape(label)}</td>
      <td style="padding:6px 0;font-weight:bold;word-break:break-word">${escape(value)}</td></tr>`).join('');
  const services = SERVICES.map(service => `<tr><td style="padding:12px 0;border-top:1px solid ${line}">
      <a href="${escape(service.url)}" style="color:${action};font-weight:bold;text-decoration:none">${escape(service.title)} &rarr;</a><br>
      <span style="color:${soft};font-size:14px">${escape(service.text)}</span></td></tr>`).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:0;background:${paper}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${paper};font-family:Arial,Helvetica,sans-serif;color:${ink};line-height:1.55">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${line};border-radius:12px">
        <tr><td align="center" bgcolor="#f6f6f6" style="padding:16px 28px;background:#f6f6f6;border-radius:11px 11px 0 0;border-bottom:3px solid ${action}">
          <a href="${SITE}/"><img src="${SITE}/images/logo-amado.jpg" width="96" alt="Amado Libros" style="display:block;border:0;font-family:${serif};font-size:22px;color:${ink}"></a>
        </td></tr>
        <tr><td style="padding:28px">
          <h1 style="margin:0 0 14px;font-family:${serif};font-size:26px;line-height:1.2">${escape(heading)}</h1>
          <p style="margin:0 0 18px">${escape(hello)}<br>${escape(intro)}</p>
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${paper};border-radius:8px"><tr><td style="padding:12px 16px">
            <table role="presentation" cellpadding="0" cellspacing="0">${summary}</table>
          </td></tr></table>
          <p style="margin:18px 0;padding:14px 16px;border-left:4px solid ${action};background:#fff7f3;font-weight:bold">${escape(CONFIRMATION_TIME_TEXT)}</p>
          <p style="margin:0 0 14px">${escape(promise)}</p>
          <p style="margin:0 0 18px">${escape(help)}</p>
          <p style="margin:0"><a href="${escape(waLink)}" style="${BUTTON};background:#1a7a48;margin:0">Escribirnos por WhatsApp</a></p>
          <h2 style="margin:32px 0 8px;font-family:${serif};font-size:20px">Todo lo que hacemos en Amado Libros</h2>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${services}</table>
        </td></tr>
        <tr><td align="center" style="padding:20px 28px;border-top:1px solid ${line};color:${soft};font-size:13px">
          ${escape(BRAND.tagline)}<br><a href="${SITE}/" style="color:${action}">www.amadolibros.com</a>
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
}

/**
 * Correo con la página de opciones que encontró el buscador. Lo manda el
 * equipo desde /panel/busquedas después de revisarlas. Nunca nombra la tienda
 * de origen ni su precio: lleva al cliente a /opciones/<token>.
 */
export function buildOptionsEmail({ name, query, code, pageUrl, count }) {
  const heading = 'Te conseguimos opciones';
  const hello = `${greeting(name)}, buscamos tu libro.`;
  const many = count === 1 ? 'una opción' : `${count} opciones`;
  const intro = `Para "${query}" encontramos ${many} que podemos traerte por encargo, con foto de cada ejemplar.`;
  const promise = 'Elegí la que te guste y te confirmamos el precio y la demora antes de que decidas. Sin compromiso.';
  const waLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hola, les escribo por las opciones de mi búsqueda ${code}.`)}`;
  const help = `Si tenés dudas, respondé este correo o escribinos por WhatsApp al ${WHATSAPP_DISPLAY} con tu código ${code}.`;
  const ink = '#1F1B18', soft = '#5A524B', line = '#E4DCCF', paper = '#FAF6EF', action = '#B4442A';
  const serif = "Georgia,'Times New Roman',serif";
  return {
    subject: `Opciones para tu búsqueda · ${code}`,
    text: [heading, '', hello, intro, '', `Ver las opciones: ${pageUrl}`, '', promise, '', help, `WhatsApp: ${waLink}`].join('\n'),
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:0;background:${paper}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${paper};font-family:Arial,Helvetica,sans-serif;color:${ink};line-height:1.55">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${line};border-radius:12px">
        <tr><td align="center" bgcolor="#f6f6f6" style="padding:16px 28px;background:#f6f6f6;border-radius:11px 11px 0 0;border-bottom:3px solid ${action}">
          <a href="${SITE}/"><img src="${SITE}/images/logo-amado.jpg" width="96" alt="Amado Libros" style="display:block;border:0;font-family:${serif};font-size:22px;color:${ink}"></a>
        </td></tr>
        <tr><td style="padding:28px">
          <h1 style="margin:0 0 14px;font-family:${serif};font-size:26px;line-height:1.2">${escape(heading)}</h1>
          <p style="margin:0 0 18px">${escape(hello)}<br>${escape(intro)}</p>
          <p style="margin:0 0 22px"><a href="${escape(pageUrl)}" style="${BUTTON};background:${action};margin:0">Ver las opciones</a></p>
          <p style="margin:0 0 14px;padding:14px 16px;border-left:4px solid ${action};background:#fff7f3;font-weight:bold">${escape(promise)}</p>
          <p style="margin:0 0 18px">${escape(help)}</p>
          <p style="margin:0"><a href="${escape(waLink)}" style="${BUTTON};background:#1a7a48;margin:0">Escribirnos por WhatsApp</a></p>
        </td></tr>
        <tr><td align="center" style="padding:20px 28px;border-top:1px solid ${line};color:${soft};font-size:13px">
          ${escape(BRAND.tagline)}<br><a href="${SITE}/" style="color:${action}">www.amadolibros.com</a>
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`,
  };
}

async function send({ fetchFn, timeoutMs, apiKey, payload, idempotencyKey }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    return response.ok && typeof data?.id === 'string' && data.id
      ? { ok: true } : { ok: false, code: 'EMAIL_DELIVERY_FAILED' };
  } catch {
    return { ok: false, code: 'EMAIL_DELIVERY_FAILED' };
  } finally {
    clearTimeout(timer);
  }
}

export function createBookRequestNotifier({ fetchFn = fetch, timeoutMs = 7000 } = {}) {
  return async function notify({ env, value, code, requestId }) {
    const apiKey = clean(env?.RESEND_API_KEY);
    const from = clean(env?.SALES_NOTIFICATION_FROM);
    const to = clean(env?.SALES_NOTIFICATION_TO).split(',').map(clean).filter(Boolean);
    if (!apiKey || !from || !to.length) return { ok: false, code: 'EMAIL_CONFIG_MISSING' };
    return send({ fetchFn, timeoutMs, apiKey, idempotencyKey: `book-request-${requestId}`,
      payload: { from, to, ...buildBookRequestEmail({ value, code }) } });
  };
}

/** Copia al cliente. Solo cuando dejó un correo; nunca frena ni invalida la solicitud. */
export function createBookRequestConfirmer({ fetchFn = fetch, timeoutMs = 7000 } = {}) {
  return async function confirm({ env, value, code, requestId }) {
    if (value?.reply_contact?.type !== 'email') return { ok: false, code: 'NO_EMAIL' };
    const apiKey = clean(env?.RESEND_API_KEY);
    const from = clean(env?.SALES_NOTIFICATION_FROM);
    if (!apiKey || !from) return { ok: false, code: 'EMAIL_CONFIG_MISSING' };
    return send({ fetchFn, timeoutMs, apiKey, idempotencyKey: `book-request-confirm-${requestId}`,
      payload: { from, to: [value.reply_contact.value], ...buildCustomerConfirmationEmail({ value, code }) } });
  };
}

/** Opciones al cliente, cuando el equipo las revisó y tocó «Mandarle las opciones por correo». */
export function createOptionsSender({ fetchFn = (...args) => fetch(...args), timeoutMs = 7000 } = {}) {
  return async function sendOptions({ env, to, requestId, ...content }) {
    const address = clean(to);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { ok: false, code: 'NO_EMAIL' };
    const apiKey = clean(env?.RESEND_API_KEY);
    const from = clean(env?.SALES_NOTIFICATION_FROM);
    if (!apiKey || !from) return { ok: false, code: 'EMAIL_CONFIG_MISSING' };
    return send({ fetchFn, timeoutMs, apiKey, idempotencyKey: `book-request-options-${requestId}`,
      payload: { from, to: [address], ...buildOptionsEmail(content) } });
  };
}

export const notifyBookRequest = createBookRequestNotifier();
export const confirmBookRequest = createBookRequestConfirmer();
export const sendOptionsEmail = createOptionsSender();

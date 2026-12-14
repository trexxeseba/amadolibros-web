import { WHATSAPP_NUMBER } from '../../shared/whatsapp-messages.js';
import { RESPONSE_TIME_TEXT, SERVICES } from '../../shared/book-request-copy.js';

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
    subject: [title, exterior, value.contact_name, code].filter(Boolean).join(' · '),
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
    ['Otros datos', value.details],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  const waLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hola, les escribo por mi búsqueda ${code}.`)}`;
  const help = `Si querés sumar un dato o una foto de la tapa, respondé este correo o escribinos por WhatsApp al ${WHATSAPP_DISPLAY} con tu código.`;
  return {
    subject: `${heading} · ${code}`,
    text: [
      heading, '', hello, intro, '',
      ...rows.map(([label, value]) => `${label}: ${value}`), '',
      RESPONSE_TIME_TEXT, promise, '',
      help, `WhatsApp: ${waLink}`, '',
      'Todo lo que hacemos en Amado Libros:',
      ...SERVICES.map(service => `- ${service.title}: ${service.text} ${service.url}`),
    ].join('\n'),
    html: `<!doctype html><html lang="es"><body style="font-family:Arial,sans-serif;color:#222;line-height:1.5;max-width:640px">
    <h1 style="font-size:22px">${escape(heading)}</h1>
    <p>${escape(hello)}<br>${escape(intro)}</p>
    <p>${rows.map(([label, value]) => `<strong>${escape(label)}:</strong> ${escape(value)}`).join('<br>')}</p>
    <p><strong>${escape(RESPONSE_TIME_TEXT)}</strong></p>
    <p>${escape(promise)}</p>
    <p>${escape(help)}</p>
    <p><a href="${escape(waLink)}" style="${BUTTON};background:#1a7a48">Escribirnos por WhatsApp</a></p>
    <h2 style="font-size:17px;margin-top:28px">Todo lo que hacemos en Amado Libros</h2>
    <ul style="padding-left:18px">${SERVICES.map(service => `<li style="margin-bottom:8px"><a href="${escape(service.url)}" style="color:#b4442a;font-weight:bold">${escape(service.title)}</a><br>${escape(service.text)}</li>`).join('')}</ul>
  </body></html>`,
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

export const notifyBookRequest = createBookRequestNotifier();
export const confirmBookRequest = createBookRequestConfirmer();

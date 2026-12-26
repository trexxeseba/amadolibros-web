export const RETIRO_DISCOUNT         = 150;
export const PICKUP_DISCOUNT_MIN_PRODUCTS_TOTAL_UYU = 1300;
export const SHIPPING_COST           = 250;
export const FREE_SHIPPING_THRESHOLD = 1500;
export const TRANSFER_FACTOR         = 0.88;
import { transferProductsTotal as cappedTransferProductsTotal } from '../_shared/descuentos.js';
import { contactValidation } from '../../shared/contact-validation.js';
export const EXPIRY_MINUTES          = 60;
export const MAX_BODY_BYTES          = 32 * 1024;
export const MAX_ITEMS               = 20;
export const MAX_QUANTITY_PER_ITEM   = 99;
export const MAX_IDEMPOTENCY_KEY_LEN = 128;
export const MAX_PRODUCT_ID_LEN      = 120;
export const MAX_NAME_LEN            = 120;
export const MAX_PHONE_LEN           = 40;
export const MAX_EMAIL_LEN           = 254;
export const MAX_ADDRESS_LEN         = 200;
export const MAX_LOCALITY_LEN        = 120;
export const MAX_DEPARTMENT_LEN      = 80;
export const MAX_NOTES_LEN           = 500;
export const BUSINESS_TIME_ZONE      = 'America/Montevideo';

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function isValidTimeString(value) {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return false;
  const [hour, minute] = value.split(':').map(Number);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

export function normalizeBuyerEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length < 5 || email.length > MAX_EMAIL_LEN) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

// CHECKOUT-SIMPLE: el correo es opcional. Vacío o ausente es válido; si la
// persona escribió algo, tiene que ser un correo bien formado.
export function buyerEmailError(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return 'Correo del comprador inválido.';
  if (value.trim() === '') return null;
  return normalizeBuyerEmail(value) ? null : 'Correo del comprador inválido.';
}

// CHECKOUT-SIMPLE: el barrio viaja dentro de la dirección. La base exige una
// localidad no vacía en los pedidos con envío, así que si no llega se usa el
// departamento, que siempre está.
export function shippingLocality(shipping) {
  const locality = typeof shipping?.locality === 'string' ? shipping.locality.trim() : '';
  if (locality) return locality;
  return typeof shipping?.department === 'string' ? shipping.department.trim() : '';
}

export function normalizeAnalyticsAttribution(value) {
  if (!isRecord(value)) return { clientId: null, sessionId: null };
  const rawClientId = typeof value.client_id === 'string' ? value.client_id.trim() : '';
  const clientId = /^\d{1,20}\.\d{1,20}$/.test(rawClientId) ? rawClientId : null;
  const rawSessionId = Number(value.session_id);
  const sessionId = Number.isSafeInteger(rawSessionId) && rawSessionId > 0
    ? rawSessionId
    : null;
  return { clientId, sessionId };
}

export function validateBody(body) {
  if (!isRecord(body)) return 'Body inválido.';

  if (!isNonEmptyString(body.idempotency_key)) return 'Falta idempotency_key.';
  if (body.idempotency_key.trim().length > MAX_IDEMPOTENCY_KEY_LEN) {
    return 'idempotency_key demasiado largo.';
  }

  if (!Array.isArray(body.items) || body.items.length === 0) return 'El carrito está vacío.';
  if (body.items.length > MAX_ITEMS) return 'Demasiados productos (máx. ' + MAX_ITEMS + ').';

  for (const item of body.items) {
    if (!isRecord(item)) return 'Item inválido.';
    if (!isNonEmptyString(item.product_id)) return 'product_id inválido.';
    if (item.product_id.trim().length > MAX_PRODUCT_ID_LEN) return 'product_id demasiado largo.';
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY_PER_ITEM) {
      return 'Cantidad inválida.';
    }
  }

  if (!['pickup', 'shipping'].includes(body.delivery_type)) return 'delivery_type inválido.';

  // PICKUP-CX-1: con retiro, el comprador tiene que aceptar explícitamente que
  // espera la confirmación por WhatsApp antes de presentarse. Se valida acá y
  // no solo en el navegador: el checkbox del checkout se puede saltear
  // llamando la API directamente, y el punto del lote es justamente que nadie
  // llegue al local antes de que el pedido esté pronto.
  if (body.delivery_type === 'pickup' && body.pickup_ack !== true) {
    return 'Para retirar tenés que aceptar esperar la confirmación por WhatsApp.';
  }

  if (!isRecord(body.buyer)) return 'Falta buyer.';
  if (!isNonEmptyString(body.buyer.name)) return 'Nombre del comprador requerido.';
  if (body.buyer.name.trim().length > MAX_NAME_LEN) return 'Nombre demasiado largo.';
  if (!isNonEmptyString(body.buyer.phone)) return 'Teléfono del comprador requerido.';
  if (body.buyer.phone.trim().length > MAX_PHONE_LEN) return 'Teléfono demasiado largo.';
  if (!contactValidation.validPhone(body.buyer.phone)) return 'Ingresá un teléfono o WhatsApp válido, con código de país si es del exterior.';
  const emailError = buyerEmailError(body.buyer.email);
  if (emailError) return emailError;

  if (body.delivery_type === 'shipping') {
    if (!isRecord(body.shipping)) return 'Falta shipping.';
    const shipping = body.shipping;

    if (!isNonEmptyString(shipping.address)) return 'Dirección requerida.';
    if (shipping.address.trim().length > MAX_ADDRESS_LEN) return 'Dirección demasiado larga.';

    if (shipping.locality !== undefined && shipping.locality !== null && typeof shipping.locality !== 'string') return 'Localidad inválida.';
    if (typeof shipping.locality === 'string' && shipping.locality.trim().length > MAX_LOCALITY_LEN) return 'Localidad demasiado larga.';

    if (!isNonEmptyString(shipping.department)) return 'Departamento requerido.';
    if (shipping.department.trim().length > MAX_DEPARTMENT_LEN) return 'Departamento demasiado largo.';

    if (shipping.requested_date && !isValidDateString(shipping.requested_date)) {
      return 'Fecha inválida (formato YYYY-MM-DD).';
    }
    if (shipping.requested_from && !isValidTimeString(shipping.requested_from)) {
      return 'Hora desde inválida (formato HH:MM).';
    }
    if (shipping.requested_to && !isValidTimeString(shipping.requested_to)) {
      return 'Hora hasta inválida (formato HH:MM).';
    }

    if (shipping.notes !== undefined && shipping.notes !== null) {
      if (typeof shipping.notes !== 'string') return 'Notas inválidas.';
      if (shipping.notes.trim().length > MAX_NOTES_LEN) return 'Notas demasiado largas.';
    }
  }

  // Club Amado (opcional): el cliente pide usar sus amaditos. El monto lo decide el servidor.
  if (body.usar_amaditos !== undefined && typeof body.usar_amaditos !== 'boolean') return 'Pedido de amaditos inválido.';

  // Premio de la Rueda o el Acertijo (opcional). El formato se valida después.
  if (body.premio_code !== undefined && body.premio_code !== null) {
    if (typeof body.premio_code !== 'string' || body.premio_code.trim().length > 20) return 'Código de premio inválido.';
  }

  return null;
}

export function dateInTimeZone(now, timeZone = BUSINESS_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function validateShippingDate(requestedDate, requestedFrom, requestedTo, now) {
  const today = dateInTimeZone(now);
  if (requestedDate && requestedDate < today) return 'La fecha solicitada ya pasó.';
  if (requestedFrom && requestedTo && requestedTo <= requestedFrom) {
    return 'La hora de fin debe ser posterior a la hora de inicio.';
  }
  return null;
}

export function consolidateItems(items) {
  const byProduct = new Map();
  for (const item of items) {
    const productId = item.product_id.trim();
    if (byProduct.has(productId)) {
      byProduct.get(productId).quantity += item.quantity;
    } else {
      byProduct.set(productId, { product_id: productId, quantity: item.quantity });
    }
  }
  return Array.from(byProduct.values()).sort((a, b) => a.product_id.localeCompare(b.product_id));
}

export function buildSnapshot(consolidatedItems, catalogItems) {
  const byId = new Map();
  for (const catalogItem of catalogItems) {
    if (isRecord(catalogItem) && typeof catalogItem.id === 'string') {
      byId.set(catalogItem.id, catalogItem);
    }
  }

  const errors = [];
  const issues = [];
  const snapshot = [];

  for (const item of consolidatedItems) {
    const catalogItem = byId.get(item.product_id);
    if (!catalogItem) {
      errors.push('Producto no encontrado: ' + item.product_id);
      issues.push({
        product_id: item.product_id,
        status: 'no_existe',
        available_quantity: 0,
      });
      continue;
    }
    if (catalogItem.status && catalogItem.status !== 'active') {
      errors.push('Producto no disponible: ' + item.product_id);
      issues.push({
        product_id: item.product_id,
        status: 'sin_stock',
        title: typeof catalogItem.title === 'string' ? catalogItem.title : '',
        author: typeof catalogItem.author === 'string' ? catalogItem.author : '',
        available_quantity: 0,
      });
      continue;
    }

    const currency = String(catalogItem.currency || catalogItem.currency_id || '').trim().toUpperCase();
    if (currency && currency !== 'UYU') {
      errors.push('Moneda no admitida para checkout: ' + item.product_id);
      issues.push({
        product_id: item.product_id,
        status: 'moneda_no_admitida',
        title: typeof catalogItem.title === 'string' ? catalogItem.title : '',
        author: typeof catalogItem.author === 'string' ? catalogItem.author : '',
        currency,
        available_quantity: 0,
      });
      continue;
    }

    const available = Number(catalogItem.available_quantity);
    if (!Number.isInteger(available) || available < 0) {
      errors.push('Stock inválido para: ' + item.product_id);
      issues.push({
        product_id: item.product_id,
        status: 'sin_stock',
        title: typeof catalogItem.title === 'string' ? catalogItem.title : '',
        author: typeof catalogItem.author === 'string' ? catalogItem.author : '',
        available_quantity: 0,
      });
      continue;
    }
    if (item.quantity > available) {
      errors.push(
        'Stock insuficiente para: ' + item.product_id +
        ' (disponible: ' + available + ')'
      );
      issues.push({
        product_id: item.product_id,
        status: available === 0 ? 'sin_stock' : 'cantidad_ajustada',
        title: typeof catalogItem.title === 'string' ? catalogItem.title : '',
        author: typeof catalogItem.author === 'string' ? catalogItem.author : '',
        available_quantity: available,
        suggested_quantity: available,
      });
      continue;
    }

    const rawPrice = Number(catalogItem.price);
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
      errors.push('Precio inválido para: ' + item.product_id);
      issues.push({
        product_id: item.product_id,
        status: 'no_existe',
        available_quantity: 0,
      });
      continue;
    }

    const unitPrice = Math.round(rawPrice);
    // Precio habitual (antes de liquidación o promo web), para el tope de 25 %
    // del descuento por transferencia. No se guarda en order_items.
    const rawHabitual = Math.round(Number(catalogItem.original_price));
    const habitualUnit = Number.isFinite(rawHabitual) && rawHabitual > unitPrice ? rawHabitual : unitPrice;
    const title = typeof catalogItem.title === 'string' ? catalogItem.title : '';
    const imageUrl = typeof catalogItem.thumbnail === 'string'
      ? catalogItem.thumbnail
      : (typeof catalogItem.pictures?.[0]?.url === 'string' ? catalogItem.pictures[0].url : null);

    snapshot.push({
      product_id: item.product_id,
      title,
      unit_price_uyu: unitPrice,
      quantity: item.quantity,
      line_total_uyu: unitPrice * item.quantity,
      habitual_unit_uyu: habitualUnit,
      image_url: imageUrl,
      observed_available_quantity: available,
    });
  }

  return { errors, issues, snapshot };
}

export function validateCartBody(body) {
  if (!isRecord(body)) return 'Body inválido.';
  if (!Array.isArray(body.items) || body.items.length === 0) return 'El carrito está vacío.';
  if (body.items.length > MAX_ITEMS) return 'Demasiados productos (máx. ' + MAX_ITEMS + ').';

  const ids = new Set();
  for (const item of body.items) {
    if (!isRecord(item)) return 'Item inválido.';
    if (!isNonEmptyString(item.product_id)) return 'product_id inválido.';
    const productId = item.product_id.trim();
    if (productId.length > MAX_PRODUCT_ID_LEN) return 'product_id demasiado largo.';
    if (ids.has(productId)) return 'Producto duplicado.';
    ids.add(productId);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY_PER_ITEM) {
      return 'Cantidad inválida.';
    }
    if (item.unit_price_uyu !== undefined) {
      const clientPrice = Number(item.unit_price_uyu);
      if (!Number.isFinite(clientPrice) || clientPrice <= 0) return 'Precio inválido.';
    }
  }
  return null;
}

export function validateCartAgainstCatalog(requestItems, catalogItems) {
  const byId = new Map();
  for (const catalogItem of catalogItems) {
    if (isRecord(catalogItem) && typeof catalogItem.id === 'string') {
      byId.set(catalogItem.id, catalogItem);
    }
  }

  return requestItems.map(requestItem => {
    const productId = requestItem.product_id.trim();
    const catalogItem = byId.get(productId);
    if (!catalogItem) {
      return { product_id: productId, status: 'no_existe', available_quantity: 0 };
    }

    const title = typeof catalogItem.title === 'string' ? catalogItem.title : '';
    const author = typeof catalogItem.author === 'string' ? catalogItem.author : '';
    const available = Number(catalogItem.available_quantity);
    const active = (!catalogItem.status || catalogItem.status === 'active') &&
      Number.isInteger(available) && available > 0;
    if (!active) {
      return {
        product_id: productId,
        status: 'sin_stock',
        title,
        author,
        available_quantity: 0,
      };
    }

    const currency = String(catalogItem.currency || catalogItem.currency_id || '').trim().toUpperCase();
    if (currency && currency !== 'UYU') {
      return {
        product_id: productId,
        status: 'moneda_no_admitida',
        title,
        author,
        currency,
        available_quantity: 0,
      };
    }

    const price = Math.round(Number(catalogItem.price));
    if (!Number.isFinite(price) || price <= 0) {
      return { product_id: productId, status: 'no_existe', available_quantity: 0 };
    }
    // Precio habitual solo informativo (promo web). El cobro usa siempre `price`.
    const originalPrice = Math.round(Number(catalogItem.original_price));
    const originalPart = Number.isFinite(originalPrice) && originalPrice > price
      ? { original_price_uyu: originalPrice }
      : {};

    if (requestItem.quantity > available) {
      return {
        product_id: productId,
        status: 'cantidad_ajustada',
        title,
        author,
        price_uyu: price,
        ...originalPart,
        available_quantity: available,
        suggested_quantity: available,
      };
    }

    const clientPrice = Number(requestItem.unit_price_uyu);
    return {
      product_id: productId,
      status: Number.isFinite(clientPrice) && Math.round(clientPrice) !== price
        ? 'precio_cambiado'
        : 'ok',
      title,
      author,
      price_uyu: price,
      ...originalPart,
      available_quantity: available,
    };
  });
}

export function qualifiesForPickupDiscount(productsTotal) {
  const total = Number(productsTotal);
  return Number.isFinite(total) &&
    total >= PICKUP_DISCOUNT_MIN_PRODUCTS_TOTAL_UYU;
}

// PREMIO (JUEGO-4): premioDiscount es lo que baja el premio de la Rueda o el
// Acertijo pagando con Mercado Pago. Se descuenta del total de productos
// (orders.products_total_uyu) para que siga valiendo la regla de la tabla
// payable = productos − retiro + envío. Los umbrales de envío gratis y de
// retiro se miran sobre los libros sin premio: el premio nunca hace aparecer
// un costo de envío ni quita el ahorro por retiro.
export function calculateTotals(snapshotItems, deliveryType, { premioDiscount = 0 } = {}) {
  const itemsTotal = snapshotItems.reduce((sum, item) => sum + item.line_total_uyu, 0);
  const premio = Number.isInteger(premioDiscount) && premioDiscount > 0 ? Math.min(premioDiscount, itemsTotal) : 0;
  const productsTotal = itemsTotal - premio;
  let pickupDiscount = 0;
  let shippingCost = 0;

  if (deliveryType === 'pickup') {
    if (qualifiesForPickupDiscount(itemsTotal)) {
      pickupDiscount = Math.min(RETIRO_DISCOUNT, productsTotal);
    }
  } else {
    shippingCost = itemsTotal < FREE_SHIPPING_THRESHOLD ? SHIPPING_COST : 0;
  }

  const payableTotal = Math.max(0, productsTotal - pickupDiscount + shippingCost);
  return { productsTotal, pickupDiscount, shippingCost, payableTotal };
}

// El 12 % se aplica únicamente a los libros. El costo de envío y el ahorro
// por retiro conservan su valor nominal. Esta función recibe totales ya
// calculados y validados por el servidor; nunca usa precios enviados por el
// navegador.
//
// TOPE-25: `transferProductsTotal` puede venir ya calculado al crear el pedido
// (orders.transfer_products_total_uyu, con el tope de 25 % por libro). Si no
// viene (pedidos anteriores), se usa el cálculo de siempre.
//
// PREMIO: en un pedido con premio, products_total_uyu ya viene sin el premio de
// Mercado Pago y transfer_products_total_uyu sin el premio de transferencia.
export function calculateTransferTotals({ productsTotal, pickupDiscount, shippingCost, transferProductsTotal: stored = null }) {
  const storedValid = Number.isInteger(stored) && stored >= 0 && stored <= productsTotal;
  const transferProductsTotal = storedValid ? stored : Math.round(productsTotal * TRANSFER_FACTOR);
  const transferDiscount = productsTotal - transferProductsTotal;
  const transferPayableTotal = Math.max(
    0,
    transferProductsTotal - pickupDiscount + shippingCost,
  );
  return { transferProductsTotal, transferDiscount, transferPayableTotal };
}

export function generateFingerprint(body, consolidatedItems) {
  const fingerprint = {
    items: consolidatedItems,
    delivery_type: body.delivery_type,
    pickup_ack: body.delivery_type === 'pickup' ? true : undefined,
    buyer: {
      name: body.buyer.name.trim(),
      phone: body.buyer.phone.trim(),
      email: normalizeBuyerEmail(body.buyer.email),
    },
  };

  const premioCode = typeof body.premio_code === 'string' ? body.premio_code.trim().toUpperCase() : '';
  if (premioCode) fingerprint.premio_code = premioCode;
  if (body.usar_amaditos === true) fingerprint.usar_amaditos = true;

  if (body.delivery_type === 'shipping') {
    fingerprint.shipping = {
      address: body.shipping.address.trim(),
      locality: shippingLocality(body.shipping),
      department: body.shipping.department.trim(),
      requested_date: body.shipping.requested_date || '',
      requested_from: body.shipping.requested_from || '',
      requested_to: body.shipping.requested_to || '',
      notes: typeof body.shipping.notes === 'string' ? body.shipping.notes.trim() : '',
    };
  }

  return JSON.stringify(fingerprint);
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generatePublicCode(now = new Date()) {
  const localDate = dateInTimeZone(now).replaceAll('-', '').slice(2);
  let suffix = '';
  for (let index = 0; index < 6; index++) {
    suffix += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return `AL-${localDate}-${suffix}`;
}

// Total de libros pagando por transferencia para guardar al crear el pedido.
// Antes del 10/11/2026 da lo mismo que round(products_total * 0.88); desde
// entonces respeta el tope de 25 % por libro (descuentos.js).
export function transferProductsTotalForSnapshot(snapshotItems, now = new Date()) {
  return cappedTransferProductsTotal(snapshotItems, now);
}

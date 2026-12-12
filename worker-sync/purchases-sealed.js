// Compras selladas: carga de compras a proveedores desde una sesión que NO
// tiene la clave del Worker y desde un repo público.
//
// El Worker genera una clave RSA-OAEP la primera vez que se la piden y guarda la
// parte privada en D1. Quien arma las compras (una sesión de Claude que leyó los
// mails y PDF) las cifra con la parte pública (scripts/purchases/sellar.mjs) y
// dispara la acción de GitHub "Importar compras", que entrega el texto cifrado
// con la clave del Worker que ya tiene. Los costos nunca quedan en claro en un
// lugar público: el texto cifrado sólo lo abre el Worker.
//
// Sellado: JSON {v:1,z,k,iv,ct} en base64url. k = clave AES-256 cifrada con RSA-OAEP
// (SHA-256); ct = documentos (comprimidos con gzip si z=1) cifrados con AES-GCM.
//
// Sólo importa documentos NUEVOS: uno ya cargado (mismo proveedor, año y número,
// aunque cambie el guion) se saltea para no pisar lo que se corrigió a mano
// (destino de la compra, fecha de recepción).
import { importPurchases, normalizeDocument, ensurePurchases, PurchaseError } from './purchases.js';

const KEY_SCHEMA = 'CREATE TABLE IF NOT EXISTS purchases_seal_key(id TEXT PRIMARY KEY,public_jwk TEXT NOT NULL,private_jwk TEXT NOT NULL,created_at INTEGER NOT NULL)';
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };

const fromB64 = value => Uint8Array.from(atob(String(value).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export async function ensureSealKey(db, now = Date.now()) {
  await db.prepare(KEY_SCHEMA).run();
  const read = async () => {
    const row = await db.prepare("SELECT public_jwk,private_jwk FROM purchases_seal_key WHERE id='main'").first();
    return row ? { publicJwk: JSON.parse(row.public_jwk), privateJwk: JSON.parse(row.private_jwk) } : null;
  };
  const existing = await read();
  if (existing) return existing;
  const pair = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey), privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  await db.prepare("INSERT OR IGNORE INTO purchases_seal_key(id,public_jwk,private_jwk,created_at) VALUES('main',?,?,?)").bind(JSON.stringify(publicJwk), JSON.stringify(privateJwk), now).run();
  // Si dos pedidos llegaron a la vez gana el primero que se guardó.
  return read();
}

export async function openSealed(privateJwk, sealed) {
  const envelope = JSON.parse(new TextDecoder().decode(fromB64(sealed)));
  if (envelope?.v !== 1) throw new Error('unsupported_version');
  const priv = await crypto.subtle.importKey('jwk', privateJwk, RSA, false, ['decrypt']);
  const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, priv, fromB64(envelope.k));
  const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  let plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(envelope.iv) }, aes, fromB64(envelope.ct)));
  if (envelope.z === 1) plain = new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  return JSON.parse(new TextDecoder().decode(plain));
}

const digits = value => String(value ?? '').replace(/\D/g, '');

// ¿Ya está cargado? Dos pruebas, porque la misma factura pudo cargarse antes con otro
// formato de número (por ejemplo el del nombre del archivo):
//  1. mismo proveedor, año y dígitos del número;
//  2. mismo proveedor y fecha, con los mismos libros y cantidades (al menos 80%).
async function alreadyLoaded(db, doc) {
  const wanted = digits(doc.document_number ?? doc.supplier_order_id);
  if (wanted) {
    const { results } = await db.prepare('SELECT document_number,supplier_order_id FROM purchase_orders WHERE supplier=? AND substr(purchase_date,1,4)=?').bind(doc.supplier, doc.purchase_date.slice(0, 4)).all();
    if (results.some(r => digits(r.document_number) === wanted || digits(r.supplier_order_id) === wanted)) return true;
  }
  const mine = new Set(doc.items.filter(i => i.identity && i.quantity > 0).map(i => `${i.identity.isbn}:${i.quantity}`));
  if (!mine.size) return false;
  const { results: rows } = await db.prepare('SELECT i.isbn,i.quantity FROM purchase_items i JOIN purchase_orders o ON o.purchase_id=i.purchase_id WHERE o.supplier=? AND o.purchase_date=? AND o.superseded_by IS NULL').bind(doc.supplier, doc.purchase_date).all();
  const have = new Set(rows.map(r => `${r.isbn}:${r.quantity}`));
  return [...mine].filter(k => have.has(k)).length >= Math.ceil(mine.size * 0.8);
}

// Completar (2/12/2026): un pedido ya cargado cuyas líneas entraron sin ISBN o sin precio (por ejemplo
// Amazon, que no trae ISBN en el mail) no tenía costo. Para cada línea que llega con ISBN y precio:
//   - si el pedido ya tiene esa ISBN sin precio, se le pone el precio;
//   - si no la tiene, se usa una línea SIN ISBN de la misma cantidad y se le ponen ISBN y precio.
// Nunca agrega líneas ni unidades, nunca pisa un precio o un ISBN ya cargado y sólo toca pedidos sin
// moneda para ponerle la del documento. Devuelve cuántas líneas completó.
async function completeLoaded(db, doc) {
  const wanted = digits(doc.document_number ?? doc.supplier_order_id);
  if (!wanted) return 0;
  const { results: orders } = await db.prepare('SELECT purchase_id,document_number,supplier_order_id,currency FROM purchase_orders WHERE supplier=? AND substr(purchase_date,1,4)=? AND superseded_by IS NULL').bind(doc.supplier, doc.purchase_date.slice(0, 4)).all();
  const order = orders.find(r => digits(r.document_number) === wanted || digits(r.supplier_order_id) === wanted);
  if (!order) return 0;
  const { results: lines } = await db.prepare('SELECT line_key,isbn,quantity,unit_price FROM purchase_items WHERE purchase_id=?').bind(order.purchase_id).all();
  const usadas = new Set(); let completed = 0; const now = Date.now();
  for (const item of doc.items) {
    if (!item.identity || !(Number(item.unit_price) > 0) || !(item.quantity > 0)) continue;
    const isbn = item.identity.isbn;
    let line = lines.find(l => l.isbn === isbn && !usadas.has(l.line_key));
    if (line && Number(line.unit_price) > 0) continue;
    if (!line) line = lines.find(l => !l.isbn && Number(l.quantity) === item.quantity && !usadas.has(l.line_key));
    if (!line) continue;
    usadas.add(line.line_key);
    await db.prepare(`UPDATE purchase_items SET isbn=?,unit_price=COALESCE(unit_price,?),discount_pct=COALESCE(discount_pct,?),line_total=COALESCE(line_total,?),match_method=CASE WHEN isbn IS NULL THEN 'completado' ELSE match_method END,match_confidence=CASE WHEN isbn IS NULL THEN 90 ELSE match_confidence END,updated_at=? WHERE purchase_id=? AND line_key=? AND (isbn IS NULL OR isbn=?)`)
      .bind(isbn, item.unit_price, item.discount_pct ?? null, item.line_total ?? null, now, order.purchase_id, line.line_key, isbn).run();
    completed++;
  }
  if (completed && !order.currency && doc.currency) await db.prepare('UPDATE purchase_orders SET currency=?,updated_at=? WHERE purchase_id=? AND currency IS NULL').bind(doc.currency, now, order.purchase_id).run();
  return completed;
}

// Quita compras que cargó este mismo circuito (PDF de un mail): para deshacer un
// duplicado. Nunca toca lo cargado a mano ni por otro camino.
async function removeLoaded(db, ids) {
  let removed = 0;
  for (const id of ids) {
    const row = await db.prepare("SELECT purchase_id FROM purchase_orders WHERE purchase_id=? AND source_type='pdf' AND source_reference LIKE 'gmail:%'").bind(id).first();
    if (!row) continue;
    await db.batch([db.prepare('DELETE FROM purchase_items WHERE purchase_id=?').bind(id), db.prepare('DELETE FROM purchase_orders WHERE purchase_id=?').bind(id)]);
    removed++;
  }
  return removed;
}

// Descifra e importa los documentos nuevos. Devuelve sólo conteos y códigos de
// error: nunca títulos, ISBN ni precios (los registros de Actions son públicos).
export async function importSealed(db, sealed, now = Date.now()) {
  if (typeof sealed !== 'string' || sealed.length < 100 || sealed.length > 200000) throw new PurchaseError('sealed_invalid');
  const { privateJwk } = await ensureSealKey(db, now);
  let payload;
  try { payload = await openSealed(privateJwk, sealed); } catch { throw new PurchaseError('decrypt_failed'); }
  const docs = Array.isArray(payload) ? payload : Array.isArray(payload?.documents) ? payload.documents : payload?.items ? [payload] : [];
  const coverage = Array.isArray(payload?.coverage) ? payload.coverage : [];
  const remove = Array.isArray(payload?.remove) ? payload.remove.filter(x => typeof x === 'string').slice(0, 20) : [];
  if (!docs.length && !coverage.length && !remove.length) throw new PurchaseError('documents_1_to_50');
  await ensurePurchases(db);
  const removed = remove.length ? await removeLoaded(db, remove) : 0;
  const fresh = [], errors = [];
  let skipped = 0, completed = 0;
  for (const [index, raw] of docs.entries()) {
    try {
      const normalized = normalizeDocument(raw);
      if (await alreadyLoaded(db, normalized)) { skipped++; completed += await completeLoaded(db, normalized); } else fresh.push(raw);
    } catch (error) { errors.push({ index, error: error instanceof PurchaseError ? error.code : 'internal_error' }); }
  }
  const result = fresh.length || coverage.length ? await importPurchases(db, { documents: fresh, coverage }, now) : { imported: 0, results: [], errors: 0 };
  for (const r of result.results) if (r.status === 'error') errors.push({ index: r.index, error: r.error });
  return { imported: result.imported, skipped_existing: skipped, completed_lines: completed, removed, errors, review: result.results.reduce((n, r) => n + (r.review?.length ?? 0), 0) };
}

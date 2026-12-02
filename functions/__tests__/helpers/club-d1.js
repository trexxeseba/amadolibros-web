// Base en memoria con la misma forma que D1, con las migraciones de pedidos,
// cuenta y Club Amado. La usan los tests del club.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function clubD1() {
  const db = new DatabaseSync(':memory:');
  const nombres = readdirSync('migrations')
    .filter(n => n.endsWith('.sql') && (n.includes('orders') || n.includes('cuenta') || n.includes('club') || /^00(17|18|19|21)_/.test(n)))
    .sort();
  for (const n of nombres) db.exec(readFileSync(`migrations/${n}`, 'utf8'));
  const wrap = sql => {
    const stmt = db.prepare(sql);
    const bound = (...args) => ({
      first: async () => stmt.get(...args) ?? null,
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => { const r = stmt.run(...args); return { meta: { changes: Number(r.changes) } }; },
      _run: () => { const r = stmt.run(...args); return { meta: { changes: Number(r.changes) } }; },
    });
    return { bind: bound, ...bound() };
  };
  return {
    raw: db,
    prepare: wrap,
    async batch(stmts) {
      db.exec('BEGIN');
      try {
        const out = stmts.map(s => s._run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

let n = 0;
/** Inserta un pedido con lo mínimo que piden las restricciones de la tabla. */
export function insertarPedido(db, { id = `ord-${++n}`, status = 'paid', paymentStatus = 'approved', email = 'ana@example.com',
  total = 2000, envio = 0, pagado = total + envio, paidAt = '2026-12-10T12:00:00.000Z', expiresAt = '2026-12-10T13:00:00.000Z',
  amaditos = 0, miembro = null } = {}) {
  const at = '2026-12-10T11:00:00.000Z';
  const delivery = envio > 0 ? 'shipping' : 'pickup';
  db.raw.prepare(
    'INSERT INTO orders (id, public_code, idempotency_key, request_fingerprint, status, payment_status, buyer_name, buyer_phone, buyer_email, ' +
    'delivery_type, address, locality, department, requested_delivery_date, requested_delivery_from, requested_delivery_to, ' +
    'products_total_uyu, pickup_discount_uyu, shipping_cost_uyu, payable_total_uyu, created_at, expires_at, updated_at, paid_at, paid_amount_uyu, ' +
    'club_amaditos_uyu, club_miembro_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).run(id, `AL-${id}`, `idem-${id}`, '{}', status, paymentStatus, 'Ana', '099123456', email,
    delivery, envio ? 'Calle 1' : null, envio ? 'Centro' : null, envio ? 'Montevideo' : null,
    envio ? '2026-12-11' : null, envio ? '10:00' : null, envio ? '12:00' : null,
    total, 0, envio, total + envio, at, expiresAt, at, status === 'paid' ? paidAt : null, status === 'paid' ? pagado : null,
    amaditos, miembro);
  return id;
}

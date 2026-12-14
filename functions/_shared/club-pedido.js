/**
 * Club Amado — amaditos al pagar en la web.
 *
 * El cliente tilda "Usar mis amaditos" en el carrito. El servidor decide
 * cuánto: hasta el 25 % de los libros y nunca más que el saldo. No se juntan
 * con un premio de la Rueda (si hay premio, gana el premio). Sí con el 12 %
 * por transferencia.
 *
 * El descuento se guarda en el pedido (orders.club_amaditos_uyu) y como un
 * movimiento `uso` atado al pedido: si el pedido vence o se cancela sin
 * pagarse, los amaditos vuelven solos al saldo.
 */
import { estadoCuenta, usoMaximo } from './club-logic.js';
import { movimientosDe, usoEnPedidoStmt } from './club-db.js';
import { resolverMiembro } from './club-sesion.js';

/**
 * Saldo para un pedido nuevo. Los usos de pedidos propios todavía abiertos no
 * se cuentan: son intentos anteriores de esta misma compra que el pedido
 * nuevo reemplaza.
 */
export async function saldoParaPedido(db, miembroId, now) {
  const movs = await movimientosDe(db, miembroId, now);
  return estadoCuenta(movs.map(m => (m.tipo === 'uso' && m.order_status === 'open' ? { ...m, cuenta: false } : m)), now).saldo;
}

/** { miembroId, monto } — monto 0 si no corresponde usar nada. */
export async function amaditosParaPedido({ request, db, now, totalLibrosUyu, premioAplicado }) {
  if (premioAplicado) return { miembroId: null, monto: 0, motivo: 'premio' };
  const quien = await resolverMiembro(request, db, now);
  if (!quien) return { miembroId: null, monto: 0, motivo: 'sin_cuenta' };
  const saldo = await saldoParaPedido(db, quien.miembroId, now);
  return { miembroId: quien.miembroId, monto: usoMaximo(saldo, totalLibrosUyu), saldo };
}

/** Sentencias que van en el mismo lote que el alta del pedido. */
export function sentenciasClubPedido(db, { orderId, publicCode, miembroId, monto, totalLibrosUyu, at }) {
  if (!miembroId || !(monto > 0)) return [];
  return [
    db.prepare('UPDATE orders SET club_miembro_id = ?, club_amaditos_uyu = ? WHERE id = ?').bind(miembroId, monto, orderId),
    usoEnPedidoStmt(db, { miembroId, orderId, publicCode, monto, baseUyu: totalLibrosUyu, at }),
  ];
}

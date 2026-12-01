// Automatización de precios de Mercado Libre (Gestión de precios).
//
// Seba eligió el 30/11/2026 (opción 1a): las publicaciones con automatización de ML
// (activa o pausada por una promo) las maneja ML. Precio Ganador no les cambia el precio
// y, si estaban en su estado, las suelta sin restaurar. La auditoría no cuenta como
// falla que su precio en ML sea otro.
//
// Antes, los dos motores movían el precio de las mismas publicaciones y la auditoría
// quedaba en rojo (35 de 40 corridas del 27 al 30/11).

// true = tiene automatización; false = no tiene (404); null = no se pudo saber.
export async function automatizadaMl(cliente, id) {
  try { await cliente.get(`/pricing-automation/items/${encodeURIComponent(id)}/automation`); return true; }
  catch (e) { if (e?.status === 404) return false; return null; }
}

// Decide qué hace el motor con una fila según la automatización. Devuelve la decisión
// nueva o null si no cambia nada. `cambia` es el conjunto de acciones que escriben.
export function decisionPorAutomatizacion(f, automatizada, cambia) {
  const escribe = cambia.has(f.d?.accion);
  if (automatizada === true) {
    if (f.previo) return { accion: 'liberar_automatizada', motivo: 'precio automatizado por Mercado Libre' };
    return escribe ? { accion: 'saltear_automatizada', motivo: 'precio automatizado por Mercado Libre' } : null;
  }
  if (automatizada === null && escribe) {
    return { accion: 'saltear_automatizacion_desconocida', motivo: 'no se pudo confirmar si tiene automatización de ML' };
  }
  return null;
}

// Qué filas hay que consultar: las que el motor va a cambiar y las que están en el estado.
export function filasARevisar(filas, cambia) {
  return filas.filter(f => f.item?.status === 'active' && (cambia.has(f.d?.accion) || f.previo));
}

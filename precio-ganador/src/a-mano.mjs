// Precios puestos a mano por Seba (23/12/2026): se respetan siempre, en Amado Libros.
//
// Antes: el motor detectaba el cambio a mano y sacaba la publicación del estado, pero en la
// corrida siguiente la tomaba como nueva y la volvía a bajar (El camino de las lágrimas,
// 16/12 y 21/12/2026). Ahora queda anotada en estado.a_mano y no se toca más.
//
// Cómo se detecta, contra lo último que el motor sabe de esa publicación:
//   - si la había cambiado el motor: el precio actual no es el que aplicó;
//   - si nunca la tocó: el precio normal no es el que vio en la corrida anterior (estado.vistos).
// Para devolver una publicación al sistema: anotarla en seguir/<cuenta>.json.

// Más cambios juntos que esto en publicaciones que el motor nunca tocó no es alguien editando a
// mano sino una herramienta masiva: no se congelan y se avisa en el log.
export const MAX_NUEVAS_A_MANO = 100;

// Con promoción, original_price es el precio normal: entrar o salir de una promo no es un cambio a mano.
export const precioNormal = item => Number(item?.original_price ?? item?.price);

export function detectar({ item, previo, visto }) {
  if (!item || item.status !== 'active' || item.variaciones || item.precio_dinamico) return null;
  if (previo) {
    if (previo.pendiente || (item.original_price ?? null) !== null) return null;
    return Number(previo.precio_aplicado) !== Number(item.price) ? 'del_sistema' : null;
  }
  const v = Number(visto), p = precioNormal(item);
  return Number.isFinite(v) && v > 0 && Number.isFinite(p) && p !== v ? 'nueva' : null;
}

// Actualiza estado.a_mano y saca esas publicaciones del estado. Devuelve conteos.
export function registrar({ estado, items, seguir = {}, ahora = new Date().toISOString(), maximo = MAX_NUEVAS_A_MANO }) {
  estado.a_mano ??= {}; estado.vistos ??= {};
  for (const id of Object.keys(estado.a_mano)) if (seguir[id]) delete estado.a_mano[id];
  // Publicaciones sincronizadas (mismo user_product_id): cuando el motor cambia una, ML cambia la otra.
  const porProducto = new Map();
  for (const [id, item] of items) if (item?.user_product_id) porProducto.set(item.user_product_id, [...(porProducto.get(item.user_product_id) ?? []), id]);
  const copiaDelMotor = (id, item) => (porProducto.get(item.user_product_id) ?? []).some(h => h !== id
    && [estado.publicaciones[h]?.precio_aplicado, estado.vistos[h]].some(p => p != null && Number(p) === precioNormal(item)));
  const delSistema = [], nuevas = [];
  for (const [id, item] of items) {
    if (seguir[id] || estado.a_mano[id]) continue;
    const t = detectar({ item, previo: estado.publicaciones[id], visto: estado.vistos[id] });
    if (t === 'del_sistema') delSistema.push(id); else if (t === 'nueva' && !copiaDelMotor(id, item)) nuevas.push(id);
  }
  const masivo = nuevas.length > maximo;
  for (const id of [...delSistema, ...(masivo ? [] : nuevas)]) {
    estado.a_mano[id] = { precio: precioNormal(items.get(id)), fecha: ahora };
    delete estado.publicaciones[id];
  }
  return { nuevas: delSistema.length + (masivo ? 0 : nuevas.length), sin_congelar: masivo ? nuevas.length : 0 };
}

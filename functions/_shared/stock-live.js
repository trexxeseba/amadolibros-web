// Stock al momento en la ficha.
//
// Cloudflare guarda el HTML de la ficha hasta 4 horas y el catálogo se
// sincroniza una vez por día. Al abrirse, la ficha pregunta a /api/stock-ficha
// si el ejemplar se vendió (en la web o en Mercado Libre) después de la foto
// con la que se armó. Si se vendió, cambia el botón de compra por la consulta.
// Si la consulta falla, la ficha queda como estaba: el carrito y el alta del
// pedido vuelven a comprobarlo.
import { loadFirmSold, loadMlSold, stockWindows } from './stock-reservations.js';

// Un "desde" muy viejo no puede usarse para reconstruir el historial de ventas.
const MAX_WINDOW_MS = 72 * 3_600_000;
const MAX_IDS = 10;

/** Consulta de la ficha → { agotado }. Devuelve null si los datos no son válidos. */
export async function stockLiveStatus(db, params, now = new Date()) {
  const ids = [...new Set(String(params.get('ids') || '').split(','))];
  const stock = Number(params.get('stock'));
  const since = Date.parse(params.get('desde') || '');
  if (ids.length > MAX_IDS || !ids.every(id => /^MLU\d{1,15}$/.test(id))) return null;
  if (!Number.isInteger(stock) || stock < 1 || !Number.isFinite(since)) return null;
  const windows = stockWindows({
    now, catalogUpdatedAt: new Date(Math.max(since, now.getTime() - MAX_WINDOW_MS)).toISOString(),
  });
  const pools = new Map([[ids[0], ids]]);
  const [web, ml] = await Promise.all([
    loadFirmSold(db, [ids[0]], windows, pools),
    loadMlSold(db, [ids[0]], windows, pools),
  ]);
  return { agotado: (web.get(ids[0]) || 0) + (ml.get(ids[0]) || 0) >= stock };
}

/** Script de la ficha. Vacío si no hay stock que comprobar. */
export function stockLiveHtml(live) {
  if (!live || !live.desde || !(live.stock > 0) || !live.ids?.length || live.ids.length > MAX_IDS) return '';
  const query = new URLSearchParams({ ids: live.ids.join(','), desde: live.desde, stock: String(live.stock) });
  const url = JSON.stringify(`/api/stock-ficha?${query}`).replace(/</g, '\\u003c');
  return `<script>(function(){
  if(!window.fetch)return;
  fetch(${url}).then(function(r){return r.ok?r.json():null;}).then(function(d){
    if(!d||d.agotado!==true)return;
    var badge=document.querySelector('.badge.in-stock');
    if(badge){badge.textContent='Se acaba de vender';badge.classList.remove('in-stock');}
    var button=document.querySelector('button.btn-cart[data-id]');
    if(button){
      var note=document.createElement('div');
      note.className='order-box';
      note.setAttribute('role','status');
      note.innerHTML='<strong>Este ejemplar se acaba de vender</strong><span>Escribinos y vemos si podemos conseguirte otro.</span>';
      button.replaceWith(note);
    }
    ['#buy-bar','.price-box','.other-channel','.other-channel-foot','.delivery-today','.shipping'].forEach(function(s){
      document.querySelectorAll(s).forEach(function(el){el.remove();});
    });
    document.body.classList.remove('has-buy-bar');
    document.querySelectorAll('.details dt').forEach(function(dt){
      if(dt.textContent.trim()==='Disponibilidad'&&dt.nextElementSibling)dt.nextElementSibling.textContent='Vendido';
    });
  }).catch(function(){});
}());</script>`;
}

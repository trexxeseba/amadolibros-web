// /panel/club — Club Amado para Gaby y Lola, desde el celular o la compu.
//
//   - Buscar a un cliente por celular o correo y ver sus amaditos.
//   - Sumar al club a un cliente de WhatsApp y generar su enlace personal
//     (el mensaje queda listo para copiar o abrir en WhatsApp).
//   - Descontar amaditos de una venta por WhatsApp (tope: 25 % del precio).
//   - Anular o restablecer un descuento, una venta por WhatsApp o un regalo.
//   - Revisar las filas de la planilla que la corrida nocturna no acreditó sola.
//
// Sólo con sesión del panel. Nada de esto toca pedidos de la web ni precios.
import { deriveSessionSecret, hasValidSession, isShortSession, resolvePanelConfig } from '../_shared/panel-auth.js';
import { normalizarEmail, normalizarTelefono } from '../_shared/club-logic.js';
import {
  acreditarCompra, anularMovimiento, asegurarMiembro, estadoMiembro, miembroPorLlave, restablecerMovimiento, usarEnWhatsapp,
} from '../_shared/club-db.js';
import { crearEnlace } from '../_shared/club-enlaces.js';
import { mensajeWhatsappDescuento, mensajeWhatsappEnlace } from '../_shared/club-textos.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = n => `$${Math.round(Number(n) || 0).toLocaleString('es-UY')}`;
const fecha = iso => new Date(iso).toLocaleDateString('es-UY', { timeZone: 'America/Montevideo', day: 'numeric', month: 'short', year: 'numeric' });

function page(body, status = 200) {
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Club Amado · Panel</title>
<style>body{font:17px system-ui;max-width:620px;margin:3vh auto;padding:16px;line-height:1.5;color:#18120e}input,textarea{font:inherit;width:100%;padding:12px;margin:6px 0 12px;box-sizing:border-box;border:1px solid #c8bdb2;border-radius:8px}textarea{min-height:190px}button,.btn{font:inherit;display:inline-block;padding:12px 18px;margin:4px 6px 4px 0;border-radius:8px;border:1px solid #18120e;background:#18120e;color:#fff;min-height:48px;text-decoration:none;cursor:pointer}button.sec,.btn.sec{background:#fff;color:#18120e}.ok{color:#1a7a3c}.err{color:#b3261e}.card{border:1px solid #d1c8be;border-radius:12px;padding:14px;margin:12px 0}.saldo{font-size:2rem;font-weight:800}small,.muted{color:#5b4f46}table{width:100%;border-collapse:collapse;font-size:15px}td,th{padding:6px 4px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}.inline{display:inline}</style>
<p><a href="/panel">← Panel</a></p><h1>Club Amado</h1>${body}</html>`, {
    status,
    headers: {
      'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

// Los pasos, a mano en la misma pantalla que se usa.
const AYUDA = `<details class="card"><summary><b>Cómo se usa</b></summary><ol>
<li>Buscá al cliente por su celular.</li>
<li>Escribí el libro y el precio completo. La pantalla calcula el descuento.</li>
<li>Cuando el cliente confirme la compra, tocá «Descontar» una vez.</li>
<li>Tocá «Mandarle el precio final por WhatsApp».</li>
<li>En la planilla anotá lo que pagó de verdad, ya con el descuento.</li>
</ol><p class="muted">¿Te equivocaste? En «Últimos movimientos» tocá «Anular» y los amaditos vuelven al cliente.</p></details>`;

// Sólo con la sesión corta de la contraseña: el equipo registrado ya no la necesita.
const REGISTRO = `<div class="card"><p><b>Entrá sin contraseña la próxima vez</b></p>
<p class="muted">Si este equipo es tuyo, registralo una vez. Después entrás con la huella o el PIN con que lo desbloqueás.</p>
<label>Nombre de este equipo<input id="nombre-equipo" maxlength="60" autocomplete="off" placeholder="Celular de Gaby"></label>
<button type="button" id="registrar-hello" data-listo="Listo. La próxima vez entrás con la huella o el PIN.">Registrar este equipo</button>
<p id="aviso-registro" role="status"></p></div><script src="/assets/panel-hello.js?v=2" defer></script>`;

const buscarHtml = (valor = '') => `<form method="post" class="card"><input type="hidden" name="accion" value="buscar">
<label>Celular o correo del cliente<input name="quien" value="${esc(valor)}" placeholder="099 123 456" autocomplete="off" required></label>
<button>Buscar</button></form>`;

function llaveDe(valor) {
  const tel = normalizarTelefono(valor);
  if (tel) return { tipo: 'tel', valor: tel };
  const email = normalizarEmail(valor);
  if (email) return { tipo: 'email', valor: email };
  return null;
}

function fichaHtml(datos, llave, extra = '') {
  const { miembro, llaves, movimientos, estado } = datos;
  const contactos = llaves.map(l => esc(l.valor) + (l.verificada_at ? ' <small class="ok">(confirmado)</small>' : '')).join(' · ');
  const vence = estado.por_vencer.length
    ? `<p class="err">Le vencen ${estado.por_vencer[0].monto} amaditos el ${esc(fecha(estado.por_vencer[0].vence_at))}.</p>` : '';
  const hidden = `<input type="hidden" name="quien" value="${esc(llave.valor)}">`;
  const nota = m => (m.anulado ? ' <small>(anulado)</small>' : m.devuelto ? ' <small>(compra devuelta)</small>' : m.cuenta ? '' : ' <small>(no se completó)</small>');
  // Lo de la web se corrige solo con el pedido; acá se deshace lo de WhatsApp y los regalos.
  const boton = m => {
    if (m.order_id || !['compra', 'uso', 'ajuste'].includes(m.tipo)) return '';
    const [accion, texto, pregunta] = m.anulado
      ? ['restablecer', 'Restablecer', '¿Volver a contar este movimiento?']
      : ['anular', 'Anular', m.tipo === 'uso' ? '¿Anular este descuento? Los amaditos vuelven al cliente.' : '¿Anular? Se le restan esos amaditos al cliente.'];
    return `<form method="post" class="inline" onsubmit="return confirm('${pregunta}')">${hidden}<input type="hidden" name="accion" value="${accion}"><input type="hidden" name="mov" value="${esc(m.id)}"><button class="sec">${texto}</button></form>`;
  };
  const movs = movimientos.slice(0, 15).map(m => `<tr><td>${esc(fecha(m.fecha))}</td><td>${esc(m.detalle || m.tipo)}${nota(m)}</td><td>${m.cuenta ? '' : '<s>'}${m.monto > 0 ? '+' : ''}${m.monto}${m.cuenta ? '' : '</s>'}</td><td>${boton(m)}</td></tr>`).join('');
  const tel = llaves.find(l => l.tipo === 'tel');
  return `<div class="card">
<p><b>${esc(miembro.nombre || 'Sin nombre')}</b> · ${contactos}</p>
<p class="saldo">${estado.saldo} amaditos</p>
<p>Nivel: <b>${esc(estado.nivel_nombre)}</b> · compras de 12 meses: ${pesos(estado.compras_12m_uyu)}</p>
${vence}${extra}
<form method="post" onsubmit="var b=this.querySelector('button');setTimeout(function(){b.disabled=true},0)">${hidden}<input type="hidden" name="accion" value="usar"><input type="hidden" name="clave" value="${crypto.randomUUID()}">
<p><b>Descontar en una venta por WhatsApp</b><br><small>Hasta el 25 % del precio del libro y nunca más que el saldo. Escribí el precio y la pantalla te dice cuánto podés descontar.</small></p>
<label>Libro<input name="libro" maxlength="200" placeholder="Título del libro" autocomplete="off"></label>
<label>Precio del libro<input name="precio" inputmode="numeric" placeholder="2000" autocomplete="off" required oninput="var p=parseInt(this.value.replace(/\\D/g,''))||0;var m=Math.min(${estado.saldo},Math.floor(p*0.25));document.getElementById('maxuso').textContent=p?('Podés descontar hasta '+m+' amaditos: el cliente paga $'+(p-m)+'.'):'';this.form.monto.value=m||''"></label>
<p id="maxuso" class="ok"></p>
<label>Amaditos a descontar<input name="monto" inputmode="numeric" autocomplete="off" required></label>
<button>Descontar</button></form>
${tel ? `<form method="post" class="inline">${hidden}<input type="hidden" name="accion" value="enlace"><button class="sec">Generar enlace para WhatsApp</button></form>` : ''}
${movs ? `<p><b>Últimos movimientos</b></p><table><tbody>${movs}</tbody></table>` : ''}
</div>`;
}

async function revisionHtml(db) {
  let filas = [];
  try {
    const r = await db.prepare('SELECT id, hoja, fila, titulo, fecha, monto_uyu, telefono, motivo FROM club_revision WHERE resuelto_at IS NULL ORDER BY creado_at DESC LIMIT 40').all();
    filas = r?.results || [];
  } catch { return ''; }
  if (!filas.length) return '<div class="card"><p><b>Planilla: para revisar</b></p><p class="muted">Nada pendiente. Todas las ventas se acreditaron solas.</p></div>';
  const items = filas.map(f => `<tr><td>${esc(f.hoja)}${f.fila ? ` fila ${f.fila}` : ''}<br><small>${esc(f.fecha || '')}</small></td><td>${esc(f.titulo || '')}<br><small>${f.fila ? `${esc(f.telefono || 'sin celular')} ·` : ''} ${f.monto_uyu != null ? pesos(f.monto_uyu) : 'sin monto'}</small><br><small class="err">${esc(f.motivo)}</small></td><td>
<form method="post" class="inline"><input type="hidden" name="accion" value="rev-acreditar"><input type="hidden" name="id" value="${esc(f.id)}"><button>${f.fila ? 'Acreditar' : 'Dejarla'}</button></form>
<form method="post" class="inline"><input type="hidden" name="accion" value="rev-descartar"><input type="hidden" name="id" value="${esc(f.id)}"><button class="sec">${f.fila ? 'Descartar' : 'Anular'}</button></form></td></tr>`).join('');
  return `<div class="card"><p><b>Planilla: para revisar</b> (${filas.length})</p><p><small>Ventas de la planilla que no se acreditaron solas. Si es una venta real y distinta, «Acreditar». Si es una fila repetida o no corresponde, «Descartar».</small></p><table><tbody>${items}</tbody></table></div>`;
}

function waUrl(tel, texto) {
  return `https://wa.me/598${tel.slice(1)}?text=${encodeURIComponent(texto)}`;
}

export function createClubPanel({ getNow = () => new Date() } = {}) {
  return async (context) => {
    const { request, env } = context;
    const url = new URL(request.url);
    const config = resolvePanelConfig(env);
    if (!config.ok || !await hasValidSession(request, await deriveSessionSecret(config.password))) return Response.redirect(`${url.origin}/panel?ir=club`, 303);
    const db = env.ORDERS_DB;
    if (!db) return page('<p class="err">Servicio no disponible.</p>', 503);
    const now = getNow();
    if (request.method === 'GET') return page(buscarHtml() + AYUDA + (isShortSession(request) ? REGISTRO : '') + await revisionHtml(db));
    if (request.method !== 'POST') return page('<p>Método no permitido.</p>', 405);
    if (request.headers.get('origin') !== url.origin) return page('<p class="err">Origen no válido.</p>', 403);

    const form = await request.formData();
    const accion = String(form.get('accion') || '');

    if (accion === 'rev-acreditar' || accion === 'rev-descartar') {
      const id = String(form.get('id') || '');
      const f = await db.prepare('SELECT * FROM club_revision WHERE id = ? AND resuelto_at IS NULL').bind(id).first();
      if (!f) return page(`<p class="err card">Esa fila ya estaba resuelta.</p>${buscarHtml()}${await revisionHtml(db)}`);
      let aviso = 'Fila descartada.';
      if (id.startsWith('sinfila:')) {
        if (accion === 'rev-descartar') await anularMovimiento(db, { id: id.slice('sinfila:'.length), motivo: 'Venta devuelta', now });
        aviso = accion === 'rev-descartar' ? 'Venta anulada: se restaron sus amaditos.' : 'La venta queda como estaba.';
      } else if (accion === 'rev-acreditar') {
        const tel = normalizarTelefono(f.telefono);
        if (!tel || !(f.monto_uyu > 0)) return page(`<p class="err card">Para acreditarla hace falta un celular válido y un monto. Corregila en la planilla: la corrida de la noche la vuelve a leer.</p>${buscarHtml()}${await revisionHtml(db)}`);
        const { id: miembroId } = await asegurarMiembro(db, { tipo: 'tel', valor: tel, origen: 'planilla', now });
        const fechaVenta = f.fecha ? `${f.fecha}T15:00:00.000Z` : now.toISOString();
        const sumados = await acreditarCompra(db, {
          miembroId, id: `wsp:${String(f.id).replace(/^rev:/, '')}`, baseUyu: f.monto_uyu, canal: 'whatsapp', fecha: fechaVenta,
          detalle: `Compra por WhatsApp: ${f.titulo || ''}`.trim(), creadoPor: 'panel', now,
        });
        aviso = `Acreditada: +${sumados} amaditos para ${tel}.`;
      }
      await db.prepare('UPDATE club_revision SET resuelto_at = ?, resolucion = ? WHERE id = ?')
        .bind(now.toISOString(), accion === 'rev-acreditar' ? 'acreditada' : 'descartada', id).run();
      return page(`<p class="ok card">${esc(aviso)}</p>${buscarHtml()}${await revisionHtml(db)}`);
    }

    const quien = String(form.get('quien') || '').trim();
    const llave = llaveDe(quien);
    if (!llave) return page(`<p class="err card">Escribí un celular uruguayo (099 123 456) o un correo.</p>${buscarHtml(quien)}`, 400);
    let miembroId = await miembroPorLlave(db, llave.tipo, llave.valor);

    if (accion === 'sumar' || accion === 'enlace') {
      if (!miembroId) ({ id: miembroId } = await asegurarMiembro(db, { tipo: llave.tipo, valor: llave.valor, origen: 'panel', now }));
    }
    if (!miembroId) {
      return page(`${buscarHtml(quien)}<div class="card"><p>${esc(llave.valor)} todavía no está en el club.</p>
<form method="post"><input type="hidden" name="quien" value="${esc(llave.valor)}"><input type="hidden" name="accion" value="sumar"><button>Sumarlo al club (recibe 100 de bienvenida)</button></form></div>`);
    }

    let extra = '';
    let vendido = null;
    if (accion === 'usar') {
      const precio = Number(String(form.get('precio') || '').replace(/\D/g, ''));
      const monto = Number(String(form.get('monto') || '').replace(/\D/g, ''));
      if (!(precio > 0)) {
        extra = '<p class="err">Falta el precio del libro.</p>';
      } else {
        const r = await usarEnWhatsapp(db, { miembroId, montoPedido: monto, precioUyu: precio, libro: form.get('libro'), creadoPor: 'panel', clave: /^[0-9a-f-]{36}$/.test(String(form.get('clave') || '')) ? String(form.get('clave')) : null, now });
        if (r.ok) vendido = { monto: r.monto, paga: precio - r.monto, libro: String(form.get('libro') || '').trim() };
        extra = r.ok
          ? `<p class="ok"><b>Listo: se descontaron ${r.monto} amaditos.</b> El cliente paga ${pesos(precio - r.monto)}${r.recortado ? ` (el máximo para ese precio era ${r.maximo})` : ''}.</p>`
          : `<p class="err">${esc(r.mensaje)}</p>`;
      }
    }

    if (accion === 'anular' || accion === 'restablecer') {
      const mov = String(form.get('mov') || '');
      const hecho = accion === 'anular'
        ? await anularMovimiento(db, { id: mov, miembroId, motivo: 'Anulado en el panel', now })
        : await restablecerMovimiento(db, { id: mov, miembroId });
      extra = hecho
        ? `<p class="ok"><b>${accion === 'anular' ? 'Anulado' : 'Restablecido'}.</b> El saldo ya está actualizado.</p>`
        : '<p class="err">Ese movimiento ya estaba así.</p>';
    }

    const datos = await estadoMiembro(db, miembroId, now);
    const telVenta = vendido && datos.llaves.find(l => l.tipo === 'tel')?.valor;
    if (telVenta) {
      const texto = mensajeWhatsappDescuento({ ...vendido, saldo: datos.estado.saldo });
      extra += `<p><a class="btn" href="${esc(waUrl(telVenta, texto))}" target="_blank" rel="noopener">Mandarle el precio final por WhatsApp</a><br><small>Se abre el chat con el mensaje escrito. Lo leés y lo mandás vos.</small></p>
<p><small>En la planilla anotá ${pesos(vendido.paga)} en MONTO COBRADO.</small></p>`;
    }
    if (accion === 'enlace') {
      const tel = datos.llaves.find(l => l.tipo === 'tel')?.valor;
      if (tel) {
        const token = await crearEnlace(db, { tipo: 'whatsapp', valor: tel, creadoPor: 'panel', now });
        const texto = mensajeWhatsappEnlace({ nombre: datos.miembro.nombre, url: `${url.origin}/mi-cuenta?t=${token}`, saldo: datos.estado.saldo });
        extra += `<p class="ok"><b>Enlace listo.</b> Vale 7 días y sirve una vez. Copiá el mensaje o abrilo directo en WhatsApp.</p>
<textarea readonly onclick="this.select()">${esc(texto)}</textarea>
<a class="btn" href="${esc(waUrl(tel, texto))}" target="_blank" rel="noopener">Abrir en WhatsApp</a>`;
      }
    }
    if (accion === 'sumar') extra += '<p class="ok"><b>Sumado al club</b> con 100 amaditos de bienvenida.</p>';
    return page(buscarHtml(quien) + fichaHtml(datos, llave, extra));
  };
}

export const onRequest = createClubPanel();

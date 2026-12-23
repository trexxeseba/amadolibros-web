/**
 * functions/panel/[[path]].js
 *
 * PANEL-BACKEND-1 — panel interno en /panel.
 *
 * Rutas:
 *   GET  /panel         → login si no hay sesión válida, tablero si la hay
 *   GET  /panel/pedido/<código> → la ficha del pedido: qué va en la caja,
 *                       a dónde va, el pago y el historial
 *   POST /panel/login   → Turnstile + contraseña → cookie de sesión firmada
 *   POST /panel/pedido/<código>/avisar → le manda al cliente el aviso de
 *                       retiro o de envío
 *   POST /panel/pedido/<código>/transferencia → marca que la transferencia
 *                       llegó al banco (ver _shared/panel-transfer.js)
 *   GET  /panel/pedidos?estado=… → lista de pedidos con pestañas (por despachar,
 *                       sin pagar, despachados, archivados, todos) y acciones
 *                       en lote
 *   POST /panel/pedidos → aplica una acción a los pedidos tildados
 *   POST /panel/pedido/<código>/accion → despachar, deshacer, cancelar (sólo
 *                       sin cobrar), archivar o desarchivar un pedido
 *   POST /panel/aviso-whatsapp/<id>/contactado → saca de la lista un aviso de
 *                       stock por WhatsApp que ya se mandó a mano
 *   GET  /panel/ajustes → datos de retiro que salen en el correo al cliente
 *   POST /panel/ajustes → los guarda en KV
 *   POST /panel/logout  → borra la cookie
 *
 * Reglas que este archivo no puede romper:
 * - El panel NO toca el catálogo ni Mercado Libre. Precio, stock, título,
 *   slug e imágenes se leen y nunca se escriben. Lo que el panel escribe: los
 *   datos de retiro en KV, una fila de historial por cada aviso que le manda
 *   a un cliente, la marca «ya le escribí» de un aviso por WhatsApp, y la
 *   marca «Transferencia recibida», que es lo único que
 *   cambia el estado de un pedido (de pendiente a pagado por transferencia).
 *   Un aviso no despacha el pedido ni le cambia el estado.
 * - Sin secrets configurados responde 503, nunca una versión "abierta".
 * - Todo lo que sale de D1 se escapa antes de entrar al HTML: los nombres y
 *   títulos los escribe gente de afuera y terminan en esta página.
 * - noindex + no-store en todas las respuestas, y ningún enlace público entra
 *   acá (no está en el sitemap ni en la navegación).
 */

import { verifyTurnstile } from '../api/_turnstile.js';
import {
  TRANSFER_CONFIRMED_EVENT,
  confirmTransfer,
  transferAmountFor,
  transferBlockedReason,
} from '../_shared/panel-transfer.js';
import {
  clearFailedLogins,
  clearedSessionCookieHeader,
  createSessionToken,
  deriveSessionSecret,
  hasValidSession,
  loginAttemptsExceeded,
  recordFailedLogin,
  PANEL_AUTH_CONSTANTS,
  resolvePanelConfig,
  sessionCookieHeader,
  timingSafeEqual,
} from '../_shared/panel-auth.js';
import {
  base64UrlEncode,
  issueChallenge,
  listPasskeys,
  registerPasskey,
  removePasskey,
  verifyPasskeyLogin,
} from '../_shared/panel-passkey.js';
import { ORDER_FILTERS, loadOrder, loadOrdersList, loadPanelData } from '../_shared/panel-data.js';
import {
  ORDER_ACTION_EVENT_LABEL,
  applyOrderAction,
  availableActions,
} from '../_shared/panel-order-actions.js';
import { trackTransferPurchase } from '../_shared/purchase-tracking.js';
import { followUpLinks } from '../_shared/panel-followup.js';
import { revenueChart, revenueTable } from '../_shared/panel-chart.js';
import { markWhatsappContacted, mergeRevenue, whatsappRestockLink } from '../_shared/panel-insights.js';
import { healthSection } from '../_shared/panel-health.js';
import {
  accountsAndSupplierSection,
  crawlDetailSection,
  mlDetailSection,
  purchasesSection,
  webInsightsSection,
} from '../_shared/panel-detalle.js';
import { ga4Section, searchConsoleSection } from '../_shared/panel-google.js';
import { loadPickup, pickupComplete, savePickup } from '../_shared/panel-settings.js';
import {
  NOTICE_EVENT_TYPE,
  NOTICE_KINDS,
  NOTICE_LABEL,
  noticeBlockedReason,
  noticeStateFromEvents,
  sendNotice,
} from '../_shared/panel-notice.js';
import { createTrackedEmailSender } from '../api/_order_email.js';

const sendTrackedEmail = createTrackedEmailSender();

// Mismo patrón que functions/api/_stock_waitlist_handler.js: el panel no puede
// aceptar un hostname de Preview que el resto del sitio rechaza, ni al revés.
const PAGES_PREVIEW_HOSTNAME_RE = /^[^.]+\.amadolibros-web\.pages\.dev$/;
const TURNSTILE_ACTION = 'panel_login';
// Script del navegador para Windows Hello (entrada y registro de equipos).
const PANEL_HELLO_SCRIPT = '/assets/panel-hello.js?v=2';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function htmlResponse(body, { status = 200, extraHeaders = {} } = {}) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      ...extraHeaders,
    },
  });
}

// Pantallas a las que se vuelve después de entrar (/panel?ir=club). Lista fija:
// nunca se redirige a una dirección que venga en el enlace.
const DESTINOS = { club: '/panel/club' };

function destinoDe(value) {
  const ir = cleanString(value);
  return Object.hasOwn(DESTINOS, ir) ? ir : '';
}

function redirectToPanel(extraHeaders = {}, ir = '') {
  return new Response(null, {
    status: 303,
    headers: {
      Location: DESTINOS[ir] || '/panel',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function resolveTurnstileEnvironment(env) {
  const appEnv = cleanString(env?.APP_ENV);
  if (appEnv === 'preview') {
    return { ok: true, isAllowedHostname: hostname => PAGES_PREVIEW_HOSTNAME_RE.test(hostname) };
  }
  if (appEnv === 'production') {
    const allowed = cleanString(env?.ALLOWED_HOSTS).split(',').map(v => v.trim()).filter(Boolean);
    if (allowed.length === 0) return { ok: false };
    const allowedSet = new Set(allowed);
    return { ok: true, isAllowedHostname: hostname => allowedSet.has(hostname) };
  }
  return { ok: false };
}

function money(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return `$ ${number.toLocaleString('es-UY')}`;
}

/**
 * Sólo el día. En la tabla del tablero la hora no aporta nada a la mirada
 * rápida y empuja la última columna fuera de la tarjeta: la fecha terminaba
 * cortada a la mitad. La hora exacta está en la ficha del pedido.
 */
function shortDay(value) {
  const raw = cleanString(value);
  if (!raw) return '—';
  return escapeHtml(raw.slice(0, 10));
}

function shortDate(value) {
  const raw = cleanString(value);
  if (!raw) return '—';
  return escapeHtml(raw.slice(0, 16).replace('T', ' '));
}

/**
 * El menú lateral. Sólo lleva a lugares que existen: el tablero, la pantalla
 * de ajustes y las secciones de esta misma página. Un menú con "Clientes" o
 * "Marketing" que no abre nada se ve bien en una captura y estorba al usarlo.
 */
function sidebar(activo = 'tablero') {
  const items = [
    { id: 'tablero', href: '/panel', texto: 'Tablero', icono: '▦' },
    { id: 'pendientes', href: '/panel#pendientes', texto: 'Para hacer', icono: '◉' },
    { id: 'ml', href: '/panel#ml', texto: 'Mercado Libre', icono: '◈' },
    { id: 'visitas', href: '/panel#visitas', texto: 'Visitas', icono: '◎' },
    { id: 'pedidos', href: '/panel/pedidos', texto: 'Pedidos web', icono: '❑' },
    { id: 'catalogo', href: '/panel#catalogo', texto: 'Catálogo', icono: '❏' },
    { id: 'salud', href: '/panel#salud', texto: 'Salud', icono: '✚' },
    { id: 'busquedas', href: '/panel#busquedas', texto: 'Qué buscan', icono: '⌕' },
    { id: 'inteligencia', href: '/panel/inteligencia', texto: 'Brújula Amado', icono: '◔' },
    { id: 'reposicion', href: '/panel/reposicion', texto: 'Reposición', icono: '↻' },
    { id: 'compras', href: '/panel/compras', texto: 'Compras', icono: '⇩' },
    { id: 'utu', href: '/panel/utu', texto: 'UTU 313', icono: '◧' },
    { id: 'codigos', href: '/panel/codigos', texto: 'Códigos WhatsApp', icono: '☏' },
    { id: 'vintage', href: '/panel/meli-vintage-lote', texto: 'Vintage', icono: '❖' },
    { id: 'ajustes', href: '/panel/ajustes', texto: 'Ajustes', icono: '✧' },
  ];
  return `<nav class="lateral" aria-label="Secciones del panel">
  <a class="marca" href="/panel"><b>Amado</b><span>Libros</span></a>
  <ul>
    ${items.map(item => `<li><a href="${item.href}"
      class="${item.id === activo ? 'aqui' : ''}"
      ${item.id === activo ? 'aria-current="page"' : ''}
      ><i aria-hidden="true">${item.icono}</i>${escapeHtml(item.texto)}</a></li>`).join('')}
  </ul>
  <form class="salir" method="POST" action="/panel/logout">
    <button class="logout" type="submit">Salir</button>
  </form>
</nav>`;
}

function layout(title, body, { nav = '' } = {}) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(title)}</title>
<style>
  /* Paleta de librería: papel, tinta y un solo acento. El panel se usa parado
     atrás del mostrador con el celular en la mano, así que lo primero tiene que
     ser legible de un vistazo y el resto tiene que poder plegarse. */
  :root {
    color-scheme: light dark;
    --papel:#faf8f5; --tarjeta:#fff; --borde:#e7e2da; --borde-suave:#f0ece5;
    --tinta:#241f1a; --tinta-media:#6b6157; --tinta-suave:#938a80;
    --acento:#9c3d2e; --acento-suave:#fdf3f1;
    --ok:#1f6b4a; --ok-suave:#eef7f2;
    --error:#b42318; --error-suave:#fef3f2;
    --alerta:#8a5200; --alerta-suave:#fdf6e7; --alerta-borde:#e8c26a;
    --sombra:0 1px 2px rgba(36,31,26,.05), 0 4px 12px rgba(36,31,26,.04);
    --radio:14px;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --papel:#191715; --tarjeta:#222020; --borde:#35312d; --borde-suave:#2c2926;
      --tinta:#f2ede7; --tinta-media:#a89f95; --tinta-suave:#7d746b;
      --acento:#e08a76; --acento-suave:#2e211d;
      --ok:#6cc79b; --ok-suave:#1c2a24;
      --error:#f0917f; --error-suave:#2e1c1a;
      --alerta:#e8c26a; --alerta-suave:#2b2418; --alerta-borde:#5c4a24;
      --sombra:0 1px 2px rgba(0,0,0,.3), 0 4px 12px rgba(0,0,0,.2);
    }
  }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--papel); color:var(--tinta);
         font:16px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
         -webkit-font-smoothing:antialiased; }
  main { max-width:1080px; margin:0 auto; padding:0 1.25rem 4rem; }
  a { color:var(--acento); }

  /* ── Cabecera ───────────────────────────────────────────────────── */
  .top, .topbar { display:flex; justify-content:space-between; align-items:center;
                  gap:1rem; flex-wrap:wrap;
                  padding:1.35rem 0 1.15rem; margin-bottom:1.5rem;
                  border-bottom:1px solid var(--borde); }
  .topbar { align-items:flex-start; }
  h1 { font-size:1.5rem; letter-spacing:-.02em; margin:0; font-weight:650; }
  h2 { font-size:1.05rem; letter-spacing:-.01em; margin:0 0 .9rem; font-weight:650; }
  h3 { font-size:.8rem; font-weight:650; text-transform:uppercase;
       letter-spacing:.06em; color:var(--tinta-suave);
       margin:1.6rem 0 .55rem; }
  h3:first-of-type { margin-top:.5rem; }
  .muted { color:var(--tinta-media); font-size:.875rem; }
  p.muted { margin:.3rem 0 0; }
  .acciones { display:flex; gap:.5rem; align-items:center; }

  /* ── Tarjetas ───────────────────────────────────────────────────── */
  .card { background:var(--tarjeta); border:1px solid var(--borde);
          border-radius:var(--radio); padding:1.35rem 1.5rem;
          margin-bottom:1.1rem; box-shadow:var(--sombra); }
  .card.alert { border-color:var(--alerta-borde); background:var(--alerta-suave); }
  .card.alert > h2::before { content:"● "; color:var(--alerta); }

  /* Lo informativo se pliega: la página tiene que empezar corta. */
  details.card { padding:0; }
  details.card > summary { list-style:none; cursor:pointer; padding:1.1rem 1.5rem;
                           font-size:1.05rem; font-weight:650; letter-spacing:-.01em;
                           display:flex; justify-content:space-between; align-items:center;
                           gap:1rem; }
  details.card > summary::-webkit-details-marker { display:none; }
  details.card > summary::after { content:"▾"; color:var(--tinta-suave);
                                  font-size:.8rem; transition:transform .15s; }
  details.card[open] > summary::after { transform:rotate(180deg); }
  details.card > summary:hover { color:var(--acento); }
  details.card > .cuerpo { padding:0 1.5rem 1.35rem; }
  details.card > summary .resumen { color:var(--tinta-suave); font-weight:400;
                                    font-size:.85rem; margin-left:auto; }

  /* ── Menú lateral ───────────────────────────────────────────────── */
  body.con-lateral { display:flex; align-items:flex-start; }
  body.con-lateral main { flex:1; min-width:0; max-width:1080px; padding-top:.5rem; }
  .lateral { position:sticky; top:0; width:200px; flex:none; height:100vh;
             background:var(--tarjeta); border-right:1px solid var(--borde);
             display:flex; flex-direction:column; padding:1.35rem 0 1rem; }
  .marca { display:block; padding:0 1.25rem 1.35rem; text-decoration:none;
           color:var(--tinta); letter-spacing:-.02em; line-height:1.15; }
  .marca b { display:block; font-size:1.15rem; font-weight:700; }
  .marca span { color:var(--tinta-suave); font-size:.85rem; }
  .lateral ul { list-style:none; margin:0; padding:0 .6rem; flex:1;
                display:flex; flex-direction:column; gap:.15rem; }
  .lateral a:not(.marca) { display:flex; align-items:center; gap:.65rem;
    padding:.55rem .65rem; border-radius:9px; text-decoration:none;
    color:var(--tinta-media); font-size:.9rem; font-weight:500; }
  .lateral a:not(.marca):hover { background:var(--papel); color:var(--tinta); }
  .lateral a.aqui { background:var(--acento-suave); color:var(--acento); font-weight:650; }
  .lateral i { font-style:normal; font-size:.9rem; width:1.1rem; text-align:center; }
  .salir { padding:0 1.25rem; margin:0; }
  .salir button { width:100%; margin:0; }

  /* ── Tarjetas de indicadores ────────────────────────────────────── */
  .tarjetas { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr));
              gap:.8rem; margin-bottom:1.1rem; }
  .tarjetas > .err { grid-column:1/-1; margin:0; padding:1rem 1.15rem; font-size:.9rem;
                     border:1px solid var(--error); border-radius:var(--radio);
                     background:var(--error-suave); }
  .kpi { background:var(--tarjeta); border:1px solid var(--borde);
         border-radius:var(--radio); padding:1rem 1.15rem; box-shadow:var(--sombra);
         display:flex; flex-direction:column; gap:.15rem; }
  .kpi span { color:var(--tinta-media); font-size:.78rem; font-weight:600;
              text-transform:uppercase; letter-spacing:.05em; }
  .kpi b { font-size:1.75rem; font-weight:650; letter-spacing:-.03em; line-height:1.15; }
  .kpi small { color:var(--tinta-suave); font-size:.8rem; }
  .kpi-alerta { border-color:var(--alerta-borde); }
  .barrita { display:block; width:100%; min-width:70px; height:.5rem; background:var(--borde-suave);
    border-radius:99px; overflow:hidden; }
  .barrita i { display:block; height:100%; background:var(--acento); border-radius:99px; }
  td.col-barra { width:22%; }
  .dos-columnas { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:0 1.5rem; }
  .stat small { display:block; font-size:.75rem; margin-top:.15rem; }
  .grid + .grid { margin-top:.75rem; }
  .kpi-alerta b { color:var(--alerta); }

  /* ── Gráfico ────────────────────────────────────────────────────── */
  .card-cabeza { display:flex; justify-content:space-between; align-items:baseline;
                 gap:1rem; margin-bottom:1rem; }
  .card-cabeza h2 { margin:0; }
  figure.grafico { margin:0; }
  figure.grafico svg { width:100%; height:auto; display:block; overflow:visible; }
  /* La grilla y el eje son recesivos: la barra es el dato, no la regla. */
  .grilla { stroke:var(--borde-suave); stroke-width:1; }
  .base { stroke:var(--borde); stroke-width:1; }
  .barra { fill:var(--acento); }
  /* Mercado Libre va abajo en la barra apilada, en el mismo tono más oscuro:
     es la misma plata, otro canal. */
  .barra-ml { fill:var(--tinta-media); }
  .leyenda { display:flex; gap:1rem; font-size:.8rem; color:var(--tinta-media); margin:0 0 .6rem; }
  .leyenda i { display:inline-block; width:.7rem; height:.7rem; border-radius:3px;
               margin-right:.35rem; vertical-align:-.05rem; }
  .leyenda .l-ml { background:var(--tinta-media); }
  .leyenda .l-web { background:var(--acento); }
  .dos-col { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr));
             gap:1.1rem; margin-bottom:1.1rem; }
  .dos-col > .card { margin:0; }
  .tarea form { margin:0; flex:none; }
  .blanco { fill:transparent; }
  .mes:hover .barra { filter:brightness(1.15); }
  .mes:hover .blanco, figure.grafico g:hover > .blanco { fill:var(--acento-suave); }
  .eje { fill:var(--tinta-suave); font-size:10px; text-anchor:middle;
         font-variant-numeric:tabular-nums; }
  .valor { fill:var(--tinta); font-size:11px; font-weight:650; text-anchor:middle; }
  .tabla-datos { margin-top:1rem; }
  .tabla-datos > summary { cursor:pointer; color:var(--tinta-media);
                           font-size:.85rem; padding:.3rem 0; }
  .tabla-datos > summary:hover { color:var(--acento); }

  /* ── Pastillas de estado ────────────────────────────────────────── */
  /* Color Y palabra: el color solo nunca alcanza. */
  .pastilla { display:inline-block; padding:.15rem .55rem; border-radius:999px;
              font-size:.78rem; font-weight:600; white-space:nowrap;
              border:1px solid transparent; }
  .p-bien   { background:var(--ok-suave);     color:var(--ok);     border-color:var(--ok); }
  .p-aviso  { background:var(--alerta-suave); color:var(--alerta); border-color:var(--alerta-borde); }
  .p-serio  { background:#fdf0e9;             color:#a1500f;       border-color:#e8b48f; }
  .p-grave  { background:var(--error-suave);  color:var(--error);  border-color:var(--error); }
  .p-neutro { background:var(--papel);        color:var(--tinta-media); border-color:var(--borde); }

  /* ── Números ────────────────────────────────────────────────────── */
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
          gap:.7rem; margin:.2rem 0 .4rem; }
  .stat { background:var(--papel); border:1px solid var(--borde-suave);
          border-radius:10px; padding:.85rem .95rem; }
  .stat b { display:block; font-size:1.6rem; line-height:1.15; font-weight:650;
            letter-spacing:-.03em; font-variant-numeric:tabular-nums; }
  .stat span { color:var(--tinta-media); font-size:.78rem; }
  .stat.alert { border-color:var(--alerta-borde); background:var(--alerta-suave); }
  .stat.alert b { color:var(--alerta); }

  /* ── Tablas ─────────────────────────────────────────────────────── */
  .scroll { overflow-x:auto; margin:0 -.35rem; padding:0 .35rem; }
  table { border-collapse:collapse; width:100%; font-size:.875rem; }
  th, td { text-align:left; padding:.6rem .7rem; white-space:nowrap; }
  th { color:var(--tinta-suave); font-weight:650; font-size:.72rem;
       text-transform:uppercase; letter-spacing:.06em;
       border-bottom:1px solid var(--borde); }
  td { border-bottom:1px solid var(--borde-suave); font-variant-numeric:tabular-nums; }
  tbody tr:last-child td { border-bottom:0; }
  tbody tr:hover { background:var(--acento-suave); }
  tbody tr a { color:var(--acento); text-decoration:none; font-weight:600; }
  tbody tr a:hover { text-decoration:underline; }

  /* ── Estados ────────────────────────────────────────────────────── */
  .err { color:var(--error); }
  .ok { color:var(--ok); }
  .empty { color:var(--tinta-suave); font-size:.875rem; margin:.4rem 0; }
  /* ── Acciones sobre pedidos ─────────────────────────────────────── */
  .acciones-pedido { display:flex; flex-wrap:wrap; gap:.5rem; align-items:center;
                     margin:-.4rem 0 1.1rem; }
  .acciones-pedido form { margin:0; }
  .acciones-pedido button, .barra-lote button { margin:0; }
  .btn-sec { background:var(--tarjeta); color:var(--tinta); border:1px solid var(--borde); }
  .btn-sec:hover { border-color:var(--tinta-suave); filter:none; }
  .acciones-pedido details { position:relative; }
  .acciones-pedido details > summary { list-style:none; cursor:pointer; }
  .acciones-pedido details > summary::-webkit-details-marker { display:none; }
  .acciones-pedido details[open] .confirmar { margin-top:.5rem; padding:.8rem 1rem;
      border:1px solid var(--error); border-radius:10px; background:var(--error-suave); }
  .acciones-pedido .confirmar p { margin:0 0 .6rem; font-size:.88rem; }
  .btn-peligro { background:var(--error); }
  .pestanas { display:flex; flex-wrap:wrap; gap:.4rem; margin:0 0 1rem; }
  .pestanas a { text-decoration:none; color:var(--tinta-media); border:1px solid var(--borde);
                border-radius:999px; padding:.35rem .85rem; font-size:.88rem; background:var(--tarjeta); }
  .pestanas a.aqui { background:var(--acento); border-color:var(--acento); color:#fff; font-weight:600; }
  .pestanas a b { font-variant-numeric:tabular-nums; margin-left:.25rem; }
  .barra-lote { position:sticky; top:0; z-index:2; display:flex; flex-wrap:wrap; gap:.5rem;
                align-items:center; padding:.7rem 0; background:var(--papel); }
  .barra-lote select { font:inherit; padding:.5rem .6rem; border:1px solid var(--borde);
                       border-radius:9px; background:var(--tarjeta); color:var(--tinta); }
  td.check, th.check { width:2.2rem; }
  td.check input, th.check input { width:1.1rem; height:1.1rem; }
  .tag { border:1px solid var(--borde); border-radius:999px; padding:.25rem .75rem;
         font-size:.78rem; color:var(--tinta-media); white-space:nowrap;
         background:var(--tarjeta); }
  .tag.alerta { border-color:var(--alerta-borde); background:var(--alerta-suave);
                color:var(--alerta); font-weight:650; }

  /* ── Botones ────────────────────────────────────────────────────── */
  button { margin-top:1rem; padding:.6rem 1.15rem; border:0; border-radius:9px;
           background:var(--acento); color:#fff; font:inherit; font-size:.9rem;
           font-weight:600; cursor:pointer; }
  button:hover { filter:brightness(1.08); }
  a.btn { display:inline-block; margin:.5rem .5rem 0 0; padding:.6rem 1.15rem; border-radius:9px;
          background:var(--acento); color:#fff; font-size:.9rem; font-weight:600; text-decoration:none; }
  a.btn:hover { filter:brightness(1.08); }
  button[disabled] { background:var(--borde); color:var(--tinta-suave); cursor:not-allowed;
                     filter:none; }
  .logout, .linkbtn { background:none; color:var(--tinta-media);
                      border:1px solid var(--borde); margin:0;
                      padding:.4rem .85rem; text-decoration:none;
                      font-size:.85rem; font-weight:500; border-radius:9px; }
  .logout:hover, .linkbtn:hover { color:var(--tinta); border-color:var(--tinta-suave);
                                  filter:none; }
  .back { display:inline-block; color:var(--tinta-media); text-decoration:none;
          font-size:.85rem; margin-bottom:.4rem; }
  .back:hover { color:var(--acento); }

  /* ── Formularios ────────────────────────────────────────────────── */
  form.login { max-width:360px; margin:14vh auto 0; }
  label { display:block; margin:.85rem 0 .3rem; font-weight:600; font-size:.875rem; }
  input[type=password], form.card input[type=text], form.card input[type=number],
  form.card textarea {
    width:100%; max-width:32rem; padding:.65rem .75rem; border:1px solid var(--borde);
    border-radius:9px; font:inherit; font-size:.95rem;
    background:var(--tarjeta); color:var(--tinta); }
  input:focus-visible, button:focus-visible, summary:focus-visible {
    outline:2px solid var(--acento); outline-offset:2px; }
  form.card textarea { resize:vertical; }
  form.card input[type=number] { max-width:7rem; }

  /* ── Ficha de pedido ────────────────────────────────────────────── */
  dl { margin:0; display:grid; grid-template-columns:auto 1fr; gap:.45rem 1rem;
       font-size:.9rem; }
  dt { color:var(--tinta-media); white-space:nowrap; }
  dd { margin:0; text-align:right; font-variant-numeric:tabular-nums; }
  dl.totales { margin-top:1rem; padding-top:.85rem; border-top:1px solid var(--borde); }
  .total { font-weight:700; font-size:1.05rem; color:var(--tinta); }
  .direccion { margin:.9rem 0 0; padding:.8rem .9rem; background:var(--papel);
               border:1px solid var(--borde-suave); border-radius:10px;
               font-size:.9rem; line-height:1.5; }
  .nota { margin:.7rem 0 0; padding:.65rem .9rem; border-left:3px solid var(--acento);
          background:var(--acento-suave); border-radius:0 8px 8px 0;
          color:var(--tinta-media); font-style:italic; font-size:.88rem; }

  /* ── Avisos ─────────────────────────────────────────────────────── */
  .ok-box { border-color:var(--ok); background:var(--ok-suave); color:var(--ok); }
  p.ok-box, section.card p.err, details.card p.err, .aviso-hecho {
    padding:.7rem .9rem; border-radius:10px; margin:.85rem 0 0; font-size:.9rem; }
  section.card p.err, details.card p.err { background:var(--error-suave); color:var(--error); }
  .aviso-hecho { background:var(--ok-suave); color:var(--ok); }
  section.card form { margin-top:1rem; }
  section.card form + form { padding-top:1rem; border-top:1px solid var(--borde-suave); }
  section.card form .muted, section.card form p { margin:0; font-size:.88rem; }

  /* ── Lista de pendientes ────────────────────────────────────────── */
  .hoy { margin-bottom:1.6rem; }
  .hoy-cabeza { display:flex; align-items:center; gap:.6rem; margin-bottom:.75rem; }
  .hoy-cabeza h2 { margin:0; font-size:1.15rem; }
  .cuenta { background:var(--acento); color:#fff; border-radius:999px;
            min-width:1.6rem; height:1.6rem; padding:0 .5rem;
            display:inline-flex; align-items:center; justify-content:center;
            font-size:.82rem; font-weight:700; font-variant-numeric:tabular-nums; }
  .cuenta-cero { background:var(--ok-suave); color:var(--ok); font-weight:600; }
  .mas { margin-top:.7rem; }

  .tareas { list-style:none; margin:0; padding:0;
            display:flex; flex-direction:column; gap:.5rem; }
  .tarea { display:flex; align-items:center; gap:1rem;
           background:var(--tarjeta); border:1px solid var(--borde);
           border-left:4px solid var(--borde); border-radius:12px;
           padding:.8rem 1rem; box-shadow:var(--sombra); }
  /* El color va en una barrita al costado, no llenando la tarjeta entera:
     con cinco cosas pendientes, cinco bloques de color cansan la vista. */
  .tarea.t-alta  { border-left-color:var(--acento); }
  .tarea.t-media { border-left-color:var(--alerta-borde); }
  .tarea.t-baja  { border-left-color:var(--borde); }
  .tarea-texto { display:flex; flex-direction:column; gap:.15rem; min-width:0; flex:1; }
  .tarea-texto b { font-weight:600; font-size:.95rem; letter-spacing:-.01em; }
  .tarea-texto .muted { font-size:.82rem; overflow:hidden;
                        text-overflow:ellipsis; white-space:nowrap; }
  .tarea .linkbtn { flex:none; }

  /* ── Cifras ─────────────────────────────────────────────────────── */
  .cifras { display:flex; flex-wrap:wrap; gap:.4rem 2rem;
            padding:.9rem 1.15rem; margin-bottom:1.1rem;
            background:var(--tarjeta); border:1px solid var(--borde);
            border-radius:var(--radio); box-shadow:var(--sombra); }
  .cifras div { display:flex; align-items:baseline; gap:.4rem; }
  .cifras b { font-size:1.05rem; font-weight:650; letter-spacing:-.02em;
              font-variant-numeric:tabular-nums; }
  .cifras span { color:var(--tinta-media); font-size:.8rem; }

  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) .p-serio {
      background:#2b1d15; color:#e8a06f; border-color:#5c3a24; }
  }

  /* En pantalla chica el lateral se acuesta arriba y se desplaza solo: un
     menú fijo de 200px sobre 390 se come media pantalla. */
  @media (max-width:820px) {
    body.con-lateral { display:block; }
    .lateral { position:static; width:auto; height:auto; flex-direction:row;
               align-items:center; gap:.5rem; padding:.7rem .9rem;
               border-right:0; border-bottom:1px solid var(--borde); }
    .marca { padding:0 .5rem 0 0; flex:none; }
    .marca b { font-size:1rem; }
    .marca span { display:none; }
    /* Sólo corre el menú, no la barra entera: si corriera la barra, «Salir»
       quedaba fuera de la pantalla y había que arrastrar para encontrarlo. */
    .lateral ul { flex-direction:row; padding:0; flex:1; gap:.3rem; min-width:0;
                  overflow-x:auto; scrollbar-width:none; }
    .lateral ul::-webkit-scrollbar { display:none; }
    .lateral li { flex:none; }
    .lateral a:not(.marca) { white-space:nowrap; padding:.4rem .6rem; }
    .lateral i { display:none; }
    .salir { padding:0; flex:none; }
    .salir button { padding:.4rem .8rem; }

    /* El gráfico no se achica hasta ser ilegible: se corre. A 340px de ancho,
       doce meses en 720 de viewBox dejan las etiquetas en 5px. */
    /* direction:rtl arranca el corrimiento del lado derecho: en el celular
       lo primero que se ve son los meses recientes, que son los que importan,
       y se arrastra hacia atrás para ver el historial. El SVG vuelve a ltr
       para que las barras no se den vuelta. */
    figure.grafico { overflow-x:auto; direction:rtl; }
    figure.grafico svg { min-width:600px; direction:ltr; }
  }

  @media (max-width:640px) {
    main { padding:0 .9rem 3rem; }
    .card { padding:1.1rem 1.15rem; }
    details.card > summary { padding:1rem 1.15rem; }
    details.card > .cuerpo { padding:0 1.15rem 1.1rem; }
    /* En el celular el subtítulo de la sección plegada empuja el título a dos
       líneas y no aporta nada: el título ya dice qué es. */
    details.card > summary .resumen { display:none; }
    /* En el celular la fila de tarea se apila: el botón abajo y a lo ancho,
       que es donde cae el pulgar. */
    .tarea { flex-direction:column; align-items:stretch; gap:.6rem; }
    .tarea .linkbtn { text-align:center; }
    .cifras { gap:.5rem 1.4rem; }
    h1 { font-size:1.3rem; }
  }
</style>
</head>
<body class="${nav ? 'con-lateral' : ''}">${nav}<main>${body}</main></body>
</html>`;
}

function loginPage({ siteKey, error = '', ir = '' }) {
  const widget = siteKey
    ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(siteKey)}" data-action="${TURNSTILE_ACTION}" data-theme="light"></div>
       <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`
    : '<p class="err">Falta configurar Turnstile para el panel.</p>';

  // Primero Windows Hello (PIN o huella del equipo); la contraseña queda plegada
  // para un equipo nuevo o si Windows Hello falla. El script arranca solo si
  // este equipo ya entró alguna vez con Windows Hello.
  return layout('Panel — Amado Libros', `
<div class="login card">
  <h1>${ir === 'club' ? 'Club Amado' : 'Panel interno'}</h1>
  <p class="muted">Amado Libros</p>
  ${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
  <button type="button" id="entrar-hello">Entrar con la huella o el PIN</button>
  <p class="muted" id="aviso-hello" role="status">Los mismos con los que desbloqueás este equipo.</p>
  <details>
    <summary>Es la primera vez en este equipo: entrar con la contraseña</summary>
    <form method="POST" action="/panel/login">
      ${ir ? `<input type="hidden" name="ir" value="${escapeHtml(ir)}">` : ''}
      <label for="panel-password">Contraseña</label>
      <input id="panel-password" name="password" type="password" autocomplete="current-password"
             required maxlength="200">
      ${widget}
      <button type="submit">Entrar</button>
    </form>
  </details>
</div>
<script src="${PANEL_HELLO_SCRIPT}" defer></script>`);
}

function statusList(rows, diccionario = ORDER_STATUS_LABEL, labelKey = 'status') {
  if (!rows.length) return '<p class="empty">Sin datos.</p>';
  return `<div class="grid">${rows.map(row => `
    <div class="stat"><b>${escapeHtml(row.total ?? 0)}</b><span>${label(diccionario, row[labelKey])}</span></div>
  `).join('')}</div>`;
}

function table(headers, rows, renderRow) {
  if (!rows.length) return '<p class="empty">Nada por acá. 👌</p>';
  return `<div class="scroll"><table>
    <thead><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(renderRow).join('')}</tbody>
  </table></div>`;
}

/** Como sectionOrError, pero una tabla que todavía no existe no es un error. */
function bloqueOVacio(block, render) {
  if (block?.empty) return `<p class="muted">${escapeHtml(block.error)}</p>`;
  return sectionOrError(block, render);
}

/** Una tarjeta abierta con cabecera, para los bloques nuevos del tablero. */
function tarjeta(id, titulo, subtitulo, contenido) {
  return `<section class="card" id="${id}">
  <div class="card-cabeza"><h2>${escapeHtml(titulo)}</h2><span class="muted">${escapeHtml(subtitulo)}</span></div>
  ${contenido}
</section>`;
}

/** Una tarjeta plegable, para lo que se consulta de vez en cuando. */
function plegable(id, titulo, resumen, contenido) {
  return `<details class="card"${id ? ` id="${id}"` : ''}>
  <summary>${escapeHtml(titulo)}<span class="resumen">${escapeHtml(resumen)}</span></summary>
  <div class="cuerpo">${contenido}</div>
</details>`;
}

function sectionOrError(block, render) {
  if (!block?.ok) {
    return `<p class="err">No se pudo cargar: ${escapeHtml(block?.error || 'error desconocido')}</p>`;
  }
  return render(block.data);
}


// Los valores crudos vienen de los CHECK de migrations/ y están en inglés.
// El panel lo usa gente, no la base: se traducen. Lo que no esté en el
// diccionario se muestra tal cual, nunca en blanco.
const ORDER_STATUS_LABEL = {
  open: 'abierto', paid: 'pagado', cancelled: 'cancelado',
  expired: 'vencido', fulfilled: 'despachado',
};
const PAYMENT_STATUS_LABEL = {
  not_started: 'sin empezar', pending: 'pendiente', approved: 'aprobado',
  rejected: 'rechazado', refunded: 'devuelto', cancelled: 'cancelado',
};
const DELIVERY_LABEL = { pickup: 'retiro', shipping: 'envío' };
const WAITLIST_STATUS_LABEL = {
  waiting: 'esperando', notified: 'avisados', cancelled: 'cancelados',
  pending: 'pendientes', sent: 'enviados', failed: 'fallidos', skipped: 'omitidos',
};

function label(diccionario, valor) {
  const clave = String(valor ?? '').trim();
  return escapeHtml(diccionario[clave] || clave || '—');
}

const EVENT_LABEL = {
  created: 'Pedido creado',
  preference_created: 'Pago iniciado',
  transfer_payment_info_viewed: 'Eligió transferencia y vio los datos bancarios',
  [TRANSFER_CONFIRMED_EVENT]: 'Transferencia recibida (marcada en el panel)',
  payment_approved: 'Pago aprobado',
  payment_pending: 'Pago pendiente',
  payment_rejected: 'Pago rechazado',
  payment_cancelled: 'Pago cancelado',
  payment_refunded: 'Pago devuelto',
  order_unavailable: 'Sin stock al confirmar',
  already_sent: 'Aviso ya enviado',
  [NOTICE_EVENT_TYPE.pickup_ready]: 'Se le avisó que está listo para retirar',
  [NOTICE_EVENT_TYPE.shipping_today]: 'Se le avisó que el envío sale hoy',
  ...ORDER_ACTION_EVENT_LABEL,
};

function deliveryWindow(order) {
  const day = shortDate(order.requested_delivery_date);
  if (day === '—') return 'Sin fecha pedida';
  const from = cleanString(order.requested_delivery_from);
  const to = cleanString(order.requested_delivery_to);
  return from && to ? `${day.slice(0, 10)}, de ${escapeHtml(from)} a ${escapeHtml(to)}` : day.slice(0, 10);
}

/**
 * La ficha de un pedido: qué va en la caja, a dónde va y qué le pasó.
 * Es la pantalla que se usa para despachar, así que lo primero es el contenido
 * y la dirección — no los identificadores internos.
 */
function noticeCard(order, events, pickup, flash) {
  const sent = noticeStateFromEvents(events);

  const botones = NOTICE_KINDS.map(kind => {
    const blocked = noticeBlockedReason({ kind, order, pickup });
    // Un aviso que no corresponde a este tipo de entrega no se muestra en
    // gris: directamente no está. La ficha de un retiro no ofrece "sale hoy".
    if (blocked === 'Este pedido es un envío, no un retiro.'
      || blocked === 'Este pedido es un retiro en el local, no un envío.') return '';

    const estado = sent[kind];
    if (estado.status === 'sent') {
      return `<p class="aviso-hecho">${escapeHtml(NOTICE_LABEL[kind])}: ya se le avisó`
        + ` el ${shortDate(estado.at)}.</p>`;
    }

    const falta = blocked
      ? `<p class="muted">${escapeHtml(blocked)}`
        + (blocked.includes('Ajustes') ? ' <a href="/panel/ajustes">Cargarlos ahora</a>.' : '')
        + '</p>'
      : '';
    const fallo = estado.status === 'failed'
      ? `<p class="err">El intento anterior falló (${escapeHtml(estado.failureCode) || 'sin código'}). Podés reintentar.</p>`
      : '';

    return `<form method="POST" action="/panel/pedido/${encodeURIComponent(order.public_code)}/avisar">
      <input type="hidden" name="kind" value="${escapeHtml(kind)}">
      ${fallo}${falta}
      <button type="submit"${blocked ? ' disabled' : ''}>${escapeHtml(NOTICE_LABEL[kind])}</button>
    </form>`;
  }).join('');

  if (!botones) return '';

  return `
<section class="card">
  <h2>Avisarle al cliente</h2>
  <p class="muted">Se manda a ${escapeHtml(order.buyer_email) || '—'}. Cada aviso sale una sola vez.</p>
  ${flash ? `<p class="${flash.ok ? 'ok-box' : 'err'}">${escapeHtml(flash.message)}</p>` : ''}
  ${botones}
</section>`;
}

/**
 * «Transferencia recibida». Sólo aparece mientras el pedido espera el pago:
 * un pedido ya cobrado muestra el resultado y no el botón.
 */
function transferCard(order, events, flash) {
  const blocked = transferBlockedReason(order);
  const flashHtml = flash ? `<p class="${flash.ok ? 'ok-box' : 'err'}">${escapeHtml(flash.message)}</p>` : '';
  if (blocked) {
    return flashHtml ? `<section class="card"><h2>Transferencia</h2>${flashHtml}</section>` : '';
  }
  const { amount, listTotal } = transferAmountFor(order);
  const eligio = events.some(event => event.event_type === 'transfer_payment_info_viewed');
  return `
<section class="card">
  <h2>¿Llegó la transferencia?</h2>
  <p class="muted">${eligio ? 'El cliente eligió transferencia y vio los datos bancarios.' : 'El cliente no llegó a ver los datos bancarios en la web; puede haberlo coordinado por WhatsApp.'}
    Monto por transferencia: <strong>${money(amount)}</strong> (lista ${money(listTotal)}).
    ${order.status === 'expired' ? 'Figura vencido, pero se puede marcar igual.' : ''}</p>
  ${flashHtml}
  <form method="POST" action="/panel/pedido/${encodeURIComponent(order.public_code)}/transferencia"
        onsubmit="return confirm('¿Confirmás que la transferencia de ${money(amount)} ya está en el banco?')">
    <button type="submit">Transferencia recibida</button>
  </form>
</section>`;
}

function followUpCard(order, items) {
  const links = followUpLinks(order, items);
  if (!links) return '';
  return `
<section class="card">
  <h2>Seguimiento: pedido sin pagar</h2>
  <p class="muted">Escribile hoy, mientras todavía lo tiene presente. El mensaje ya está armado; lo revisás y tocás enviar.</p>
  <p>
    ${links.whatsapp ? `<a class="btn" href="${escapeHtml(links.whatsapp)}" target="_blank" rel="noopener">Escribirle por WhatsApp</a>` : '<span class="muted">Sin teléfono válido para WhatsApp.</span>'}
    ${links.mailto ? `<a class="btn" href="${escapeHtml(links.mailto)}">Escribirle por correo</a>` : ''}
  </p>
  <p class="nota">“${escapeHtml(links.texto)}”</p>
</section>`;
}

function orderPage(found, { pickup, flash = null, transferFlash = null, actionFlash = null } = {}) {
  const { order, items, events } = found;
  const units = items.reduce((total, item) => total + Number(item.quantity || 0), 0);
  const esRetiro = order.delivery_type === 'pickup';
  const pending = order.payment_status === 'approved' && !order.fulfilled_at;

  const body = `
<div class="topbar">
  <div>
    <a class="back" href="/panel/pedidos">← Pedidos</a>
    <h1>${escapeHtml(order.public_code)}</h1>
    <p class="muted">${escapeHtml(order.buyer_name)} · ${escapeHtml(units)} libro${units === 1 ? '' : 's'} · ${shortDate(order.created_at)}</p>
  </div>
  <span class="tag ${pending ? 'alerta' : ''}">${pending ? 'Pagado sin despachar' : label(ORDER_STATUS_LABEL, order.status)}${order.archived_at ? ' · archivado' : ''}</span>
</div>

${accionesPedido(order)}
${actionFlash ? `<p class="${actionFlash.ok ? 'ok-box' : 'err'}" role="status">${escapeHtml(actionFlash.message)}</p>` : ''}

<section class="card">
  <h2>Qué va en la caja</h2>
  ${table(['Cant.', 'Libro', 'Publicación', 'Precio'], items, row => `
    <tr><td>${escapeHtml(row.quantity)}×</td>
        <td>${escapeHtml(row.title)}</td>
        <td>${escapeHtml(row.product_id)}</td>
        <td>${money(row.line_total_uyu)}</td></tr>`)}
  <dl class="totales">
    <dt>Libros</dt><dd>${money(Number(order.products_total_uyu) + (Number(order.premio_discount_uyu) || 0))}</dd>
    ${Number(order.shipping_cost_uyu) ? `<dt>Envío</dt><dd>${money(order.shipping_cost_uyu)}</dd>` : ''}
    ${Number(order.pickup_discount_uyu) ? `<dt>Descuento por retiro</dt><dd>−${money(order.pickup_discount_uyu)}</dd>` : ''}
    ${order.premio_code ? `<dt>Premio ${escapeHtml(order.premio_code)}</dt><dd>−${money(order.premio_discount_uyu)}</dd>` : ''}
    <dt class="total">Total</dt><dd class="total">${money(order.payable_total_uyu)}</dd>
  </dl>
  ${order.premio_code ? `<p class="muted">El premio se aplicó a ${escapeHtml(items.find(row => row.product_id === order.premio_product_id)?.title || 'un libro del pedido')}.</p>` : ''}
</section>

<section class="card">
  <h2>${esRetiro ? 'Retira en el local' : 'A dónde va'}</h2>
  <dl>
    <dt>Entrega</dt><dd>${esRetiro ? 'Retiro' : 'Envío'}</dd>
    <dt>Teléfono</dt><dd>${escapeHtml(order.buyer_phone)}</dd>
    <dt>Correo</dt><dd>${escapeHtml(order.buyer_email)}</dd>
    <dt>Fecha pedida</dt><dd>${deliveryWindow(order)}</dd>
  </dl>
  ${esRetiro ? '' : `<p class="direccion">${escapeHtml(order.address)}<br>${escapeHtml(order.locality)}, ${escapeHtml(order.department)}</p>`}
  ${cleanString(order.delivery_notes) ? `<p class="nota">“${escapeHtml(order.delivery_notes)}”</p>` : ''}
</section>

<section class="card">
  <h2>Pago</h2>
  <dl>
    <dt>Estado</dt><dd>${label(PAYMENT_STATUS_LABEL, order.payment_status)}</dd>
    <dt>Medio</dt><dd>${escapeHtml(order.payment_provider) || '—'}</dd>
    <dt>ID de pago</dt><dd>${escapeHtml(order.payment_id) || '—'}</dd>
    <dt>Cobrado</dt><dd>${shortDate(order.paid_at)}${order.paid_amount_uyu != null ? ` · ${money(order.paid_amount_uyu)}` : ''}</dd>
    <dt>Despachado</dt><dd>${shortDate(order.fulfilled_at)}</dd>
  </dl>
</section>

${followUpCard(order, items)}

${transferCard(order, events, transferFlash)}

${noticeCard(order, events, pickup, flash)}

<section class="card">
  <h2>Historial</h2>
  ${table(['Qué pasó', 'Cuándo'], events, row => `
    <tr><td>${escapeHtml(EVENT_LABEL[row.event_type] || row.event_type)}</td>
        <td>${shortDate(row.created_at)}</td></tr>`)}
</section>`;

  return layout(`Pedido ${order.public_code}`, body);
}


/**
 * Ajustes: los datos de retiro que el equipo carga y que despues salen en el
 * correo al cliente. Es la unica pantalla del panel que escribe, y escribe
 * solo estos cuatro campos en KV.
 */
function settingsPage(pickup, { saved = false, error = '', passkeys = [] } = {}) {
  const falta = !pickupComplete(pickup);
  return layout('Ajustes - Amado Libros', `
<div class="topbar">
  <div>
    <a class="back" href="/panel">&larr; Pedidos</a>
    <h1>Ajustes</h1>
    <p class="muted">Lo que se escribe acá aparece en los correos que recibe el cliente.</p>
  </div>
</div>

${saved ? '<p class="card ok-box">Guardado.</p>' : ''}
${error ? `<p class="card err">No se pudo guardar: ${escapeHtml(error)}</p>` : ''}
${falta ? '<p class="card alert">Falta completar dirección, barrio u horarios. Hasta que estén, el aviso de retiro no se puede enviar.</p>' : ''}

<form class="card" method="POST" action="/panel/ajustes">
  <h2>Retiro en el local</h2>

  <label for="address">Dirección</label>
  <input id="address" name="address" type="text" maxlength="160" autocomplete="off"
         placeholder="Calle y número, apartamento o local" value="${escapeHtml(pickup.address)}">

  <label for="zone">Barrio y ciudad</label>
  <input id="zone" name="zone" type="text" maxlength="120" autocomplete="off"
         placeholder="Pocitos, Montevideo" value="${escapeHtml(pickup.zone)}">

  <label for="hours">Horarios</label>
  <textarea id="hours" name="hours" maxlength="240" rows="3"
            placeholder="Lunes a viernes de 10 a 18, sábados de 10 a 13">${escapeHtml(pickup.hours)}</textarea>

  <label for="holdDays">Días que se guarda el pedido</label>
  <input id="holdDays" name="holdDays" type="number" min="1" max="90" value="${escapeHtml(pickup.holdDays)}">
  <p class="muted">Se le dice al cliente en el correo de retiro.</p>

  <button type="submit">Guardar</button>
</form>
${passkeySection(passkeys)}`);
}

function passkeySection(passkeys) {
  const filas = passkeys.length
    ? `<ul class="equipos">${passkeys.map(p => `
      <li><b>${escapeHtml(p.nombre)}</b> <span class="muted">desde ${escapeHtml(String(p.creado || '').slice(0, 10))}</span>
        <form method="POST" action="/panel/passkey/quitar" style="display:inline">
          <input type="hidden" name="id" value="${escapeHtml(p.id)}">
          <button type="submit">Quitar</button>
        </form></li>`).join('')}</ul>`
    : '<p class="muted">Todavía no hay equipos registrados.</p>';
  return `
<section class="card">
  <h2>Entrar con Windows Hello</h2>
  <p class="muted">Registrá cada equipo una vez. Después el panel pide el PIN o la huella de ese equipo, y la sesión dura 30 días, que se renuevan solos cada día que usás el panel.</p>
  ${filas}
  <label for="nombre-equipo">Nombre de este equipo</label>
  <input id="nombre-equipo" type="text" maxlength="60" autocomplete="off" placeholder="PC de Seba">
  <button type="button" id="registrar-hello">Registrar este equipo</button>
  <p class="muted" id="aviso-registro" role="status"></p>
</section>
<script src="${PANEL_HELLO_SCRIPT}" defer></script>`;
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

/**
 * Rutas de Windows Hello. Entrar no pide sesión (es la entrada); registrar y
 * quitar equipos sí. Todas son POST y rechazan otro origen.
 */
async function handlePasskey(context, config, path) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
  const kv = env?.AMADO_KV;
  if (!kv) return jsonResponse({ ok: false, error: 'kv_no_disponible' }, 503);
  const ip = clientIp(request);
  const opts = { origin: url.origin, rpId: url.hostname };

  if (path === '/panel/passkey/opciones-entrada') {
    if (await loginAttemptsExceeded(kv, ip)) return jsonResponse({ ok: false, error: 'demasiados_intentos' }, 429);
    const ids = (await listPasskeys(kv)).map(p => p.id);
    if (!ids.length) return jsonResponse({ ok: false, error: 'sin_equipos' }, 404);
    return jsonResponse({ challenge: await issueChallenge(kv, 'entrada'), rpId: url.hostname, ids });
  }

  if (path === '/panel/passkey/entrar') {
    if (await loginAttemptsExceeded(kv, ip)) return jsonResponse({ ok: false, error: 'demasiados_intentos' }, 429);
    let body;
    try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'datos_invalidos' }, 400); }
    const result = await verifyPasskeyLogin(kv, body, opts);
    if (!result.ok) {
      await recordFailedLogin(kv, ip);
      return jsonResponse({ ok: false, error: result.error }, 401);
    }
    await clearFailedLogins(kv, ip);
    const ttlSeconds = PANEL_AUTH_CONSTANTS.PASSKEY_SESSION_TTL_SECONDS;
    const token = await createSessionToken(await deriveSessionSecret(config.password), { ttlSeconds });
    return jsonResponse({ ok: true }, 200, { 'Set-Cookie': sessionCookieHeader(token, { ttlSeconds }) });
  }

  // De acá para abajo, con la sesión abierta.
  if (!(await hasValidSession(request, await deriveSessionSecret(config.password)))) {
    return jsonResponse({ ok: false, error: 'sin_sesion' }, 401);
  }

  if (path === '/panel/passkey/opciones-registro') {
    const ids = (await listPasskeys(kv)).map(p => p.id);
    return jsonResponse({
      challenge: await issueChallenge(kv, 'registro'),
      rpId: url.hostname,
      userId: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16))),
      ids,
    });
  }

  if (path === '/panel/passkey/registrar') {
    let body;
    try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'datos_invalidos' }, 400); }
    const result = await registerPasskey(kv, body, opts);
    return jsonResponse(result.ok ? { ok: true } : { ok: false, error: result.error }, result.ok ? 200 : 400);
  }

  if (path === '/panel/passkey/quitar') {
    const form = await request.formData();
    await removePasskey(kv, cleanString(form.get('id')));
    return new Response(null, {
      status: 303,
      headers: { Location: '/panel/ajustes', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' },
    });
  }

  return new Response('Not Found', { status: 404 });
}

async function handleSettingsSave(context) {
  const { request } = context;
  // La cookie de sesión es SameSite=Lax, así que un POST desde otro sitio ni
  // siquiera la lleva. El origen se verifica igual, por las dudas.
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return new Response('Forbidden', { status: 403 });
  }

  const form = await request.formData();
  const result = await savePickup(context.env, {
    address: form.get('address'),
    zone: form.get('zone'),
    hours: form.get('hours'),
    holdDays: form.get('holdDays'),
  });

  return htmlResponse(settingsPage(result.pickup, {
    saved: result.ok,
    error: result.ok ? '' : result.error,
    passkeys: await listPasskeys(context.env?.AMADO_KV),
  }), { status: result.ok ? 200 : 500 });
}

/**
 * Una fila de trabajo: qué hay que hacer, sobre quién, y por dónde se hace.
 * Reemplaza a las cuatro tablas que había antes. Una tabla con encabezados
 * para mostrar dos filas es un informe; esto es una lista de cosas para hacer.
 */
function tarea({ urgencia = 'media', que, quien, detalle = '', enlace = null, accion = 'Abrir', extra = '' }) {
  return `<li class="tarea t-${urgencia}">
    <div class="tarea-texto">
      <b>${que}</b>
      <span class="muted">${quien}${detalle ? ` · ${detalle}` : ''}</span>
    </div>
    ${enlace ? `<a class="linkbtn" href="${enlace}">${escapeHtml(accion)}</a>` : ''}
    ${extra}
  </li>`;
}

/** Un botón que aplica una acción a un pedido y vuelve a donde estaba. */
function botonAccion(code, accion, texto, { volver = '', clase = 'linkbtn' } = {}) {
  return `<form method="POST" action="/panel/pedido/${encodeURIComponent(code)}/accion">
      <input type="hidden" name="accion" value="${escapeHtml(accion)}">
      ${volver ? `<input type="hidden" name="volver" value="${escapeHtml(volver)}">` : ''}
      <button class="${clase}" type="submit">${escapeHtml(texto)}</button>
    </form>`;
}

const ACCION_TEXTO = {
  despachar: 'Marcar como despachado',
  deshacer: 'Deshacer despacho',
  cancelar: 'Cancelar pedido',
  archivar: 'Archivar',
  desarchivar: 'Desarchivar',
};

/**
 * La barra de acciones de la ficha, arriba de todo. Cancelar pide una
 * confirmación (un <details>, sin JavaScript) porque no se deshace desde acá.
 */
function accionesPedido(order) {
  const code = order.public_code;
  return `<div class="acciones-pedido">
    ${availableActions(order).map(accion => {
      if (accion === 'cancelar') {
        return `<details>
          <summary class="linkbtn">Cancelar pedido</summary>
          <div class="confirmar">
            <p>El pedido no está cobrado. Cancelarlo lo saca de «sin pagar» y no se puede deshacer desde el panel.</p>
            ${botonAccion(code, 'cancelar', 'Sí, cancelar', { clase: 'btn-peligro' })}
          </div>
        </details>`;
      }
      const principal = accion === 'despachar';
      return botonAccion(code, accion, ACCION_TEXTO[accion], { clase: principal ? '' : 'btn-sec' });
    }).join('')}
  </div>`;
}

/**
 * Avisos por WhatsApp cuyo libro hoy tiene stock. Sin catálogo no se sabe
 * cuáles: no se inventa ninguno.
 */
function whatsappListos(data) {
  if (!data.whatsapp?.ok || !data.catalog?.ok) return [];
  const stock = data.catalog.data.stockById;
  if (!(stock instanceof Map)) return [];
  return data.whatsapp.data.waiting.filter(row => (stock.get(String(row.product_id)) || 0) > 0);
}

/**
 * Todo lo que necesita que alguien haga algo, en un solo lugar y ordenado por
 * urgencia. Antes estaba repartido en cuatro tablas y una lista aparte, y
 * había que leerlas todas para saber si había algo pendiente.
 */
function tareasPendientes(data) {
  const filas = [];

  if (data.stuck?.ok) {
    const stuck = data.stuck.data;
    for (const row of stuck.paidNotFulfilled) {
      filas.push(tarea({
        urgencia: 'alta',
        que: `Despachar ${escapeHtml(row.public_code)}`,
        quien: escapeHtml(row.buyer_name),
        detalle: `${money(row.payable_total_uyu)} · pagado ${shortDate(row.paid_at)}`,
        enlace: `/panel/pedido/${encodeURIComponent(row.public_code)}`,
        accion: 'Ver pedido',
        extra: botonAccion(row.public_code, 'despachar', 'Despachado', { volver: 'tablero' }),
      }));
    }
    for (const row of stuck.waitlistRestocked) {
      filas.push(tarea({
        urgencia: 'alta',
        que: 'Avisar que llegó',
        quien: escapeHtml(row.product_title),
        detalle: `${escapeHtml(row.email)} · repuesto ${shortDate(row.restocked_at)}`,
      }));
    }
    for (const row of stuck.paymentHanging) {
      filas.push(tarea({
        urgencia: 'media',
        que: `Pago sin resolver · ${escapeHtml(row.public_code)}`,
        quien: escapeHtml(row.buyer_name),
        detalle: `${money(row.payable_total_uyu)} · desde ${shortDate(row.created_at)}`,
      }));
    }
    for (const row of stuck.notificationFailed) {
      filas.push(tarea({
        urgencia: 'media',
        que: 'Aviso interno que falló',
        quien: escapeHtml(row.product_title),
        detalle: label(WAITLIST_STATUS_LABEL, row.internal_notification_status),
      }));
    }
  }

  for (const row of whatsappListos(data)) {
    const enlace = whatsappRestockLink(row);
    filas.push(`<li class="tarea t-alta">
    <div class="tarea-texto">
      <b>Avisar por WhatsApp que llegó</b>
      <span class="muted">${escapeHtml(row.product_title)} · pedido ${shortDay(row.created_at)}${enlace ? '' : ' · el número no es válido'}</span>
    </div>
    ${enlace ? `<a class="linkbtn" href="${escapeHtml(enlace)}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>` : ''}
    <form method="POST" action="/panel/aviso-whatsapp/${encodeURIComponent(row.id)}/contactado">
      <button class="linkbtn" type="submit">Ya le escribí</button>
    </form>
  </li>`);
  }

  const missing = data.catalog?.ok ? (data.catalog.data.missingImage || { count: 0, items: [] }) : null;
  if (missing?.count) {
    for (const row of missing.items) {
      filas.push(tarea({
        urgencia: row.priority === 0 ? 'alta' : 'baja',
        que: 'Falta la foto',
        quien: escapeHtml(row.title),
        detalle: label({ active: 'activo', paused: 'pausado', closed: 'cerrado' }, row.status),
        enlace: row.id ? `https://www.amadolibros.com/libro/${escapeHtml(row.id)}` : null,
        accion: 'Ver ficha',
      }));
    }
  }

  return { filas, missing };
}

/** La píldora de estado. Color Y palabra: el color solo nunca alcanza. */
function pastilla(diccionario, valor, tono) {
  return `<span class="pastilla p-${tono}">${label(diccionario, valor)}</span>`;
}

function tonoPedido(status) {
  if (status === 'fulfilled') return 'bien';
  if (status === 'paid') return 'aviso';
  if (status === 'cancelled' || status === 'expired') return 'grave';
  return 'neutro';
}

function tonoPago(status) {
  if (status === 'approved') return 'bien';
  if (status === 'pending' || status === 'not_started') return 'aviso';
  if (status === 'rejected' || status === 'cancelled') return 'grave';
  if (status === 'refunded') return 'serio';
  return 'neutro';
}

const VINTAGE_VEREDICTO = {
  ok: 'publicando', idle: 'en pausa o terminada', stalled: 'sin altas nuevas',
  supplier_late: 'esperando la lista de SBS', waiting_supplier: 'esperando la lista de SBS',
  warming_up: 'revisando la lista nueva', unknown: 'sin datos todavía',
};

function numero(value) {
  return escapeHtml((Number(value) || 0).toLocaleString('es-UY'));
}

/** Lo vendido en 30 días, sumando los dos canales. Si ML no cargó, se dice. */
function ventasKpi(data) {
  const web = data.orders?.ok ? data.orders.data.paidLast30 : null;
  const ml = data.mlSales?.ok ? data.mlSales.data.last30 : null;
  if (!web && !ml) return '';
  const total = (Number(web?.total_uyu) || 0) + (Number(ml?.total_uyu) || 0);
  const partes = [
    ml ? `ML ${money(ml.total_uyu)} · ${numero(ml.orders)} venta${Number(ml.orders) === 1 ? '' : 's'}` : 'ML sin datos',
    web ? `web ${money(web.total_uyu)} · ${numero(web.total)} pedido${Number(web.total) === 1 ? '' : 's'}` : 'web sin datos',
  ];
  return `<article class="kpi">
    <span>Vendido · 30 días</span>
    <b>${money(total)}</b>
    <small>${partes.join(' — ')}</small>
    ${ml ? `<small>${numero(ml.units)} libros en Mercado Libre${ml.otherCurrencyOrders ? ` · ${numero(ml.otherCurrencyOrders)} en otra moneda, no sumadas` : ''}</small>` : ''}
  </article>`;
}

function vintageKpi(data) {
  if (!data.vintage?.ok) {
    return `<article class="kpi"><span>Amado Vintage</span><b>—</b>
      <small>sin datos en este entorno</small></article>`;
  }
  const v = data.vintage.data;
  const trabado = v.verdict === 'stalled' || v.verdict === 'supplier_late';
  return `<article class="kpi${trabado ? ' kpi-alerta' : ''}">
    <span>Amado Vintage</span>
    <b>${numero(v.published)}${v.target ? `<small> / ${numero(v.target)}</small>` : ''}</b>
    <small>${numero(v.today)} hoy · ${numero(v.week)} en 7 días${v.review ? ` · ${numero(v.review)} para revisar` : ''}</small>
    <small>${escapeHtml(VINTAGE_VEREDICTO[v.verdict] || v.verdict || '—')} · lista SBS ${v.feedFresh ? 'vigente' : 'vencida'}</small>
  </article>`;
}

function busquedasSection(block) {
  return `<section class="card" id="busquedas">
  <div class="card-cabeza">
    <h2>Lo que buscan y no tenemos</h2>
    <span class="muted">últimos ${block?.ok ? escapeHtml(block.data.days) : 30} días</span>
  </div>
  ${sectionOrError(block, misses => `
    <p class="muted">Búsquedas en la web que no encontraron ningún libro: ${numero(misses.searches)} en total,
      ${numero(misses.queries)} distintas. Son pistas de qué conseguir o publicar.</p>
    ${table(['Búsqueda', 'Veces', 'Días', 'Última'], misses.top, row => `
      <tr><td>${escapeHtml(row.query)}</td><td>${numero(row.total)}</td>
          <td>${numero(row.days)}</td><td>${shortDay(row.last_seen)}</td></tr>`)}
  `)}
</section>`;
}

function muestras(titulo, filas, render) {
  if (!filas.length) return '';
  return `<h3>${escapeHtml(titulo)}</h3><ul class="muestras">${filas.map(render).join('')}</ul>`;
}

function libroEnlace(row) {
  const id = /^MLU\d+$/.test(String(row?.id || '')) ? String(row.id) : '';
  const titulo = escapeHtml(row?.title || id || '(sin título)');
  return id ? `<a href="https://www.amadolibros.com/libro/${id}">${titulo}</a>` : titulo;
}

function cambiosCatalogoSection(block) {
  return `<section class="card" id="cambios">
  <div class="card-cabeza">
    <h2>Qué cambió en el catálogo</h2>
    <span class="muted">últimos ${block?.ok ? escapeHtml(block.data.days) : 7} días</span>
  </div>
  ${sectionOrError(block, cambios => {
    const t = cambios.totals;
    return `
    <div class="grid">
      <div class="stat"><b>${numero(t.added)}</b><span>altas</span></div>
      <div class="stat${t.removed > 50 ? ' alert' : ''}"><b>${numero(t.removed)}</b><span>bajas</span></div>
      <div class="stat"><b>${numero(t.out_of_stock)}</b><span>se agotaron</span></div>
      <div class="stat"><b>${numero(t.back_in_stock)}</b><span>volvieron al stock</span></div>
      <div class="stat"><b>${numero(t.price_up)}</b><span>subieron de precio</span></div>
      <div class="stat"><b>${numero(t.price_down)}</b><span>bajaron de precio</span></div>
    </div>
    <p class="muted">${numero(cambios.syncs)} syncs en la semana${cambios.lastSync
      ? ` · el último ${shortDate(cambios.lastSync.synced_at)} UTC, ${numero(cambios.lastSync.available_items)} con stock de ${numero(cambios.lastSync.total_items)}`
      : ''}.</p>
    ${cambios.samplesFrom ? `<details class="tabla-datos"><summary>Ejemplos del sync del ${shortDate(cambios.samplesFrom)}</summary>
      ${muestras('Altas', cambios.samples.added, row => `<li>${libroEnlace(row)}</li>`)}
      ${muestras('Bajas', cambios.samples.removed, row => `<li>${libroEnlace(row)}</li>`)}
      ${muestras('Cambios de precio', cambios.samples.price_changes, row => `<li>${libroEnlace(row)}: ${money(row.from)} → ${money(row.to)}</li>`)}
    </details>` : ''}`;
  })}
</section>`;
}

const LOTE_ACCIONES = {
  'por-despachar': ['despachar', 'archivar'],
  'sin-pagar': ['cancelar', 'archivar'],
  despachados: ['deshacer', 'archivar'],
  archivados: ['desarchivar'],
  todos: ['archivar'],
};

function ordersListPage(list, { flash = null } = {}) {
  const acciones = LOTE_ACCIONES[list.filtro] || [];
  const pestanas = Object.entries(ORDER_FILTERS).map(([clave, spec]) => `<a href="/panel/pedidos?estado=${clave}"
      class="${clave === list.filtro ? 'aqui' : ''}">${escapeHtml(spec.titulo)}<b>${escapeHtml(list.counts[clave])}</b></a>`).join('');
  const body = `
<header class="top">
  <div>
    <h1>Pedidos web</h1>
    <p class="muted">Tildá los pedidos y elegí qué hacer con todos juntos. Archivar no borra nada.</p>
  </div>
</header>
<nav class="pestanas" aria-label="Filtrar pedidos">${pestanas}</nav>
${flash ? `<p class="${flash.ok ? 'ok-box' : 'err'}" role="status">${escapeHtml(flash.message)}</p>` : ''}
<form method="POST" action="/panel/pedidos">
  <input type="hidden" name="estado" value="${escapeHtml(list.filtro)}">
  ${acciones.length && list.rows.length ? `<div class="barra-lote">
    <select name="accion" aria-label="Acción para los pedidos tildados">
      ${acciones.map(accion => `<option value="${accion}">${escapeHtml(ACCION_TEXTO[accion])}</option>`).join('')}
    </select>
    <button type="submit">Aplicar a los tildados</button>
    <span class="muted">${list.filtro === 'sin-pagar' ? 'Cancelar sólo aplica a pedidos sin cobrar.' : ''}</span>
  </div>` : ''}
  <section class="card">
    ${table(['', 'Pedido', 'Comprador', 'Entrega', 'Estado', 'Pago', 'Total', 'Creado'], list.rows, row => `
      <tr><td class="check"><input type="checkbox" name="codigo" value="${escapeHtml(row.public_code)}"
              aria-label="Elegir ${escapeHtml(row.public_code)}"></td>
          <td><a href="/panel/pedido/${encodeURIComponent(row.public_code)}">${escapeHtml(row.public_code)}</a></td>
          <td>${escapeHtml(row.buyer_name)}</td>
          <td>${label(DELIVERY_LABEL, row.delivery_type)}</td>
          <td>${pastilla(ORDER_STATUS_LABEL, row.status, tonoPedido(row.status))}</td>
          <td>${pastilla(PAYMENT_STATUS_LABEL, row.payment_status, tonoPago(row.payment_status))}</td>
          <td>${money(row.payable_total_uyu)}</td>
          <td>${shortDay(row.created_at)}</td></tr>`)}
    ${list.rows.length >= list.limit ? `<p class="muted">Se muestran los ${escapeHtml(list.limit)} primeros.</p>` : ''}
  </section>
</form>`;
  return layout('Pedidos — Amado Libros', body, { nav: sidebar('pedidos') });
}

function dashboardPage(data) {
  const env = data.environment;
  const { filas, missing } = tareasPendientes(data);
  const totalTareas = (data.stuck?.ok ? data.stuck.data.total : 0) + (missing?.count || 0)
    + whatsappListos(data).length;
  const rotas = [
    !data.stuck?.ok ? data.stuck?.error : null,
    !data.catalog?.ok ? data.catalog?.error : null,
  ].filter(Boolean);
  const pagadosSinDespachar = data.stuck?.ok ? data.stuck.data.paidNotFulfilled.length : null;
  const det = data.detalle || {};
  const gaTotals = data.google?.ok && !data.google.data.missing && !data.google.data.ga4?.error
    ? data.google.data.ga4?.totals : null;

  return layout('Panel — Amado Libros', `
<header class="top">
  <div>
    <h1>Tablero</h1>
    <p class="muted">
      ${escapeHtml(env.appEnv)} ·
      checkout ${env.checkoutEnabled ? '<span class="ok">encendido</span>' : '<span class="err">apagado</span>'} ·
      D1 ${env.hasOrdersDb ? '<span class="ok">ok</span>' : '<span class="err">sin binding</span>'} ·
      ${shortDate(data.generatedAt)} UTC
    </p>
  </div>
  <a class="linkbtn" href="/panel/club">Club Amado</a>
  <a class="linkbtn" href="/panel/ajustes">Ajustes</a>
</header>

${sectionOrError(data.orders, orders => `
<section class="tarjetas">
  ${ventasKpi(data)}
  ${gaTotals ? `<article class="kpi">
    <span>Personas en la web · 28 días</span>
    <b>${escapeHtml(Number(gaTotals.activeUsers || 0).toLocaleString('es-UY'))}</b>
    <small>${escapeHtml(Number(gaTotals.sessions || 0).toLocaleString('es-UY'))} visitas (GA4)</small>
  </article>` : ''}
  <article class="kpi${pagadosSinDespachar ? ' kpi-alerta' : ''}">
    <span>Pagados sin despachar</span>
    <b>${escapeHtml(pagadosSinDespachar ?? '—')}</b>
    <small>${pagadosSinDespachar ? 'esperando que salgan' : 'nada esperando'}</small>
  </article>
  ${sectionOrError(data.catalog, catalog => `
  <article class="kpi">
    <span>Libros publicados</span>
    <b>${escapeHtml(catalog.feed.activeTotal)}</b>
    <small>${escapeHtml(catalog.withStock)} con stock</small>
  </article>
  <article class="kpi${catalog.missingImage?.count ? ' kpi-alerta' : ''}">
    <span>Fichas sin foto</span>
    <b>${escapeHtml(catalog.missingImage?.count ?? 0)}</b>
    <small>no salen en Google</small>
  </article>`)}
  ${vintageKpi(data)}
</section>`)}

${sectionOrError(data.salud, salud => healthSection(salud, { catalogo: data.catalog?.ok ? data.catalog.data : null }))}

<section class="hoy" id="pendientes">
  <div class="hoy-cabeza">
    <h2>Para hacer ahora</h2>
    ${totalTareas
      ? `<span class="cuenta">${escapeHtml(totalTareas)}</span>`
      : '<span class="cuenta cuenta-cero">al día</span>'}
  </div>
  ${rotas.map(mensaje => `<p class="err">No se pudo cargar: ${escapeHtml(mensaje)}</p>`).join('')}
  ${pagadosSinDespachar ? '<p class="muted mas"><a href="/panel/pedidos?estado=por-despachar">Despachar o archivar varios a la vez →</a></p>' : ''}
  ${filas.length
    ? `<ul class="tareas">${filas.join('')}</ul>`
    : (rotas.length ? '' : '<p class="empty">Nada pendiente. Todo despachado y todas las fichas con foto. 👌</p>')}
  ${missing && missing.count > missing.items.length
    ? `<p class="muted mas">Y ${escapeHtml(missing.count - missing.items.length)} fichas sin foto más.
       Sin foto no salen en Google: es lo que Search Console reporta como «Falta el campo image».</p>`
    : ''}
</section>

<section class="card grafico" id="facturacion">
  <div class="card-cabeza">
    <h2>Ventas por mes</h2>
    <span class="muted">últimos 12 meses</span>
  </div>
  ${sectionOrError(data.revenue, web => {
    const revenue = data.mlSales?.ok ? mergeRevenue(web, data.mlSales.data) : web;
    return `
    ${data.mlSales?.ok
      ? '<p class="leyenda"><span><i class="l-ml"></i>Mercado Libre</span><span><i class="l-web"></i>Web</span></p>'
      : `<p class="muted">Solo la web: las ventas de Mercado Libre no se pudieron cargar (${escapeHtml(data.mlSales?.error || 'sin datos')}).</p>`}
    ${revenue.mlCoveredFrom ? `<p class="muted">Las ventas de Mercado Libre están cargadas desde el ${escapeHtml(revenue.mlCoveredFrom)}; antes de esa fecha la barra muestra solo la web.</p>` : ''}
    ${revenueChart(revenue)}
    ${revenueTable(revenue)}
  `;
  })}
</section>

${tarjeta('ml', 'Mercado Libre en detalle', 'ventas reales de la cuenta', bloqueOVacio(det.ml, mlDetailSection))}

${tarjeta('visitas', 'Visitas a la web', 'GA4 · últimos 28 días', sectionOrError(data.google, ga4Section))}

${tarjeta('google', 'Cómo nos encuentran en Google', 'Search Console · 28 días', sectionOrError(data.google, searchConsoleSection))}

<div class="dos-col">
${busquedasSection(data.searchMisses)}
${cambiosCatalogoSection(data.catalogChanges)}
</div>

${sectionOrError(data.orders, orders => `
<section class="card" id="pedidos">
  <div class="card-cabeza">
    <h2>Últimos pedidos</h2>
    <span class="muted">${escapeHtml(orders.recent.length)} más recientes</span>
  </div>
  ${table(['Pedido', 'Comprador', 'Entrega', 'Estado', 'Pago', 'Total', 'Creado'], orders.recent, row => `
    <tr><td><a href="/panel/pedido/${encodeURIComponent(row.public_code)}">${escapeHtml(row.public_code)}</a></td>
        <td>${escapeHtml(row.buyer_name)}</td>
        <td>${label(DELIVERY_LABEL, row.delivery_type)}</td>
        <td>${pastilla(ORDER_STATUS_LABEL, row.status, tonoPedido(row.status))}</td>
        <td>${pastilla(PAYMENT_STATUS_LABEL, row.payment_status, tonoPago(row.payment_status))}</td>
        <td>${money(row.payable_total_uyu)}</td>
        <td>${shortDay(row.created_at)}</td></tr>`)}
</section>`)}

${tarjeta('web', 'Web: qué se vende y quién compra', 'pedidos de amadolibros.com', bloqueOVacio(det.web, webInsightsSection))}

${plegable('compras-resumen', 'Compras a proveedores', 'qué entró y de quién', bloqueOVacio(det.compras, purchasesSection))}

<details class="card" id="catalogo">
  <summary>Catálogo y Google Shopping<span class="resumen">qué llega al feed</span></summary>
  <div class="cuerpo">
  ${sectionOrError(data.catalog, catalog => `
    <p class="muted">Catálogo generado: ${shortDate(catalog.generatedAt)}</p>
    <h3>Cuántos llegan a Google Shopping</h3>
    <div class="grid">
      <div class="stat"><b>${escapeHtml(catalog.feed.activeTotal)}</b><span>libros activos</span></div>
      <div class="stat"><b>${escapeHtml(catalog.feed.eligible)}</b><span>pasan la puerta comercial</span></div>
      <div class="stat ${catalog.feed.blocked ? 'alert' : ''}"><b>${escapeHtml(catalog.feed.blocked)}</b><span>quedan afuera</span></div>
      <div class="stat"><b>${escapeHtml(catalog.withoutIsbn)}</b><span>sin ISBN</span></div>
    </div>
    ${catalog.feed.blockers.length
      ? `<p class="muted">Por qué quedan afuera:</p>
         ${table(['Motivo', 'Libros'], catalog.feed.blockers, row => `
           <tr><td>${escapeHtml(row.reason)}</td><td>${escapeHtml(row.total)}</td></tr>`)}`
      : ''}
    <p class="muted">
      Esta es sólo la primera puerta: precio, moneda, stock, enlace y que se reconozca
      como libro. Después hay una segunda —que la portada esté lista— que no se mide acá.
      O sea que la cantidad real de ofertas en Merchant es <b>igual o menor</b> a
      ${escapeHtml(catalog.feed.eligible)}, nunca mayor.
    </p>
  `)}
  </div>
</details>

<details class="card">
  <summary>Avisos de stock<span class="resumen">gente esperando reposición</span></summary>
  <div class="cuerpo">
  ${sectionOrError(data.waitlist, waitlist => `
    ${statusList(waitlist.byStatus, WAITLIST_STATUS_LABEL)}
    ${data.whatsapp?.ok
      ? `<p class="muted">Por WhatsApp: ${numero(data.whatsapp.data.waiting.length)} esperando, ${numero(whatsappListos(data).length)} ya con stock (están en «Para hacer ahora»).</p>`
      : ''}
    <h3>Libros más esperados</h3>
    ${table(['Libro', 'ID', 'Personas'], waitlist.topProducts, row => `
      <tr><td>${escapeHtml(row.product_title)}</td><td>${escapeHtml(row.product_id)}</td>
          <td>${escapeHtml(row.total)}</td></tr>`)}
  `)}
  </div>
</details>

<details class="card">
  <summary>Rastreo de Google<span class="resumen">Googlebot, no visitas</span></summary>
  <div class="cuerpo">
  <p class="muted">
    Esto es Googlebot rastreando el sitio, no visitas de personas. Las visitas reales
    están en <a href="#visitas">Visitas a la web</a> (GA4).
  </p>
  ${sectionOrError(data.crawl, crawl => table(
    ['Día', 'Requests', 'Errores', 'Googlebot verificado'],
    crawl.days,
    row => `<tr><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.requests ?? 0)}</td>
                <td>${escapeHtml(row.errors ?? 0)}</td>
                <td>${escapeHtml(row.verified_googlebot ?? 0)}</td></tr>`,
  ))}
  ${bloqueOVacio(det.rastreo, crawlDetailSection)}
  </div>
</details>

${plegable('', 'Cuentas de clientes y proveedor SBS', 'Google Sign-In y lista de stock', accountsAndSupplierSection(
    det.cuentas?.ok ? det.cuentas.data : null,
    det.sbs?.ok ? det.sbs.data : null,
  ) || '<p class="muted">Sin datos todavía en este entorno.</p>')}`, { nav: sidebar('tablero') });
}

function clientIp(request) {
  return cleanString(request?.headers?.get?.('cf-connecting-ip'));
}

async function handleLogin(context, config) {
  const { request, env } = context;
  const ip = clientIp(request);

  if (await loginAttemptsExceeded(env?.AMADO_KV, ip)) {
    return htmlResponse(
      loginPage({
        siteKey: cleanString(env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY),
        error: 'Demasiados intentos fallidos. Probá de nuevo en 15 minutos.',
      }),
      { status: 429 },
    );
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return htmlResponse(
      loginPage({ siteKey: cleanString(env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY), error: 'Formulario inválido.' }),
      { status: 400 },
    );
  }

  const ir = destinoDe(form.get('ir'));
  const siteKey = cleanString(env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY);
  const fail = async (message, status = 401) => {
    await recordFailedLogin(env?.AMADO_KV, ip);
    return htmlResponse(loginPage({ siteKey, error: message, ir }), { status });
  };

  const turnstileEnv = resolveTurnstileEnvironment(env);
  const turnstileSecret = cleanString(env?.TURNSTILE_SECRET_KEY);
  if (!turnstileEnv.ok || !turnstileSecret) {
    return htmlResponse(
      loginPage({ siteKey, error: 'El panel no está configurado para validar Turnstile.', ir }),
      { status: 503 },
    );
  }

  const turnstile = await verifyTurnstile(
    cleanString(form.get('cf-turnstile-response')),
    turnstileSecret,
    ip,
    { action: TURNSTILE_ACTION, isAllowedHostname: turnstileEnv.isAllowedHostname },
  );
  if (!turnstile.ok) return fail('No pudimos verificar que seas humano. Recargá y probá otra vez.');

  // La contraseña se compara en tiempo constante y el mensaje de error es el
  // mismo para "vacía" y "equivocada": nada de lo que responde el panel dice
  // qué tan cerca estuvo el intento.
  const submitted = form.get('password');
  if (!timingSafeEqual(typeof submitted === 'string' ? submitted : '', config.password)) {
    return fail('Contraseña incorrecta.');
  }

  await clearFailedLogins(env?.AMADO_KV, ip);
  const token = await createSessionToken(await deriveSessionSecret(config.password));
  return redirectToPanel({ 'Set-Cookie': sessionCookieHeader(token) }, ir);
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  // Pages sólo enruta /panel y /panel/* hasta acá; se normaliza la barra final.
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;

  const config = resolvePanelConfig(context.env);
  if (!config.ok) {
    // Sin contraseña no hay panel: ni login ni tablero. Nunca "abierto por defecto".
    return htmlResponse(
      layout('Panel no disponible', '<main class="card"><h1>Panel no disponible</h1>'
        + `<p class="muted">Falta PANEL_PASSWORD en este entorno (mínimo ${PANEL_AUTH_CONSTANTS.MIN_PASSWORD_LENGTH} caracteres).</p></main>`),
      { status: 503 },
    );
  }

  if (path === '/panel/logout') {
    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
    return redirectToPanel({ 'Set-Cookie': clearedSessionCookieHeader() });
  }

  if (path === '/panel/login') {
    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
    return handleLogin(context, config);
  }

  if (path.startsWith('/panel/passkey/')) return handlePasskey(context, config, path);

  if (path === '/panel/ajustes') {
    if (!['GET', 'POST'].includes(request.method)) {
      return new Response('Method Not Allowed', { status: 405 });
    }
    if (!(await hasValidSession(request, await deriveSessionSecret(config.password)))) {
      return htmlResponse(loginPage({
        siteKey: cleanString(context.env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY),
      }));
    }
    if (request.method === 'POST') return handleSettingsSave(context);
    return htmlResponse(settingsPage(await loadPickup(context.env), {
      passkeys: await listPasskeys(context.env?.AMADO_KV),
    }));
  }

  const avisoWhatsapp = /^\/panel\/aviso-whatsapp\/([^/]+)\/contactado$/.exec(path);
  if (avisoWhatsapp) {
    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
    if (!(await hasValidSession(request, await deriveSessionSecret(config.password)))) {
      return htmlResponse(loginPage({
        siteKey: cleanString(context.env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY),
      }));
    }
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
    const db = context.env?.ORDERS_DB;
    if (db) await markWhatsappContacted(db, decodeURIComponent(avisoWhatsapp[1]));
    return new Response(null, {
      status: 303,
      headers: { Location: '/panel#pendientes', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' },
    });
  }

  if (path === '/panel/pedidos') {
    if (!['GET', 'POST'].includes(request.method)) return new Response('Method Not Allowed', { status: 405 });
    if (!(await hasValidSession(request, await deriveSessionSecret(config.password)))) {
      return htmlResponse(loginPage({
        siteKey: cleanString(context.env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY),
      }));
    }
    const db = context.env?.ORDERS_DB;
    if (!db) return htmlResponse(layout('Pedidos', '<main class="card"><p class="err">ORDERS_DB no está disponible.</p></main>'), { status: 503 });
    if (request.method === 'POST') {
      const origin = request.headers.get('origin');
      if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
      const form = await request.formData();
      const estado = cleanString(form.get('estado'));
      const flash = await applyOrderAction({ db, action: cleanString(form.get('accion')), codes: form.getAll('codigo') });
      return htmlResponse(ordersListPage(await loadOrdersList(db, estado), { flash }), { status: flash.ok ? 200 : 422 });
    }
    return htmlResponse(ordersListPage(await loadOrdersList(db, cleanString(url.searchParams.get('estado')))));
  }

  const pedido = /^\/panel\/pedido\/([^/]+)(\/avisar|\/transferencia|\/accion)?$/.exec(path);
  if (pedido) {
    const accion = pedido[2] ? pedido[2].slice(1) : '';
    const avisar = Boolean(accion);
    const metodo = avisar ? 'POST' : 'GET';
    if (request.method !== metodo) return new Response('Method Not Allowed', { status: 405 });
    if (!(await hasValidSession(request, await deriveSessionSecret(config.password)))) {
      return htmlResponse(loginPage({
        siteKey: cleanString(context.env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY),
      }));
    }
    // La cookie es SameSite=Strict, así que un POST desde otro sitio ni la
    // lleva. El origen se verifica igual, por las dudas.
    if (avisar) {
      const origin = request.headers.get('origin');
      if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
    }

    const db = context.env?.ORDERS_DB;
    // Un pedido inexistente y un código inválido responden igual: la ficha no
    // sirve para averiguar qué códigos existen.
    const found = db ? await loadOrder(db, decodeURIComponent(pedido[1])) : null;
    if (!found) {
      return htmlResponse(
        layout('Pedido no encontrado', '<main class="card"><a class="back" href="/panel/pedidos">← Pedidos</a>'
          + '<h1>Pedido no encontrado</h1><p class="muted">Revisá el código.</p></main>'),
        { status: 404 },
      );
    }

    const pickup = await loadPickup(context.env);
    if (!avisar) return htmlResponse(orderPage(found, { pickup }));

    if (accion === 'accion') {
      const form = await request.formData();
      const actionFlash = await applyOrderAction({ db, action: cleanString(form.get('accion')), codes: [found.order.public_code] });
      // Desde el tablero se vuelve al tablero: despachar varios seguidos sin
      // entrar y salir de cada ficha.
      if (cleanString(form.get('volver')) === 'tablero') {
        return new Response(null, {
          status: 303,
          headers: { Location: '/panel#pendientes', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' },
        });
      }
      const fresh = await loadOrder(db, found.order.public_code) || found;
      return htmlResponse(orderPage(fresh, { pickup, actionFlash }), { status: actionFlash.ok ? 200 : 422 });
    }

    if (accion === 'transferencia') {
      const transferFlash = await confirmTransfer({ db, order: found.order });
      // La compra se informa a GA4 y Meta sólo si la transferencia quedó
      // marcada; en segundo plano, para no demorar el panel. Idempotente por
      // pedido; GA4 detrás de GA4_TRANSFER_PURCHASE_ENABLED (sólo producción)
      // y Meta detrás de META_TRACKING_ENABLED, por separado.
      if (transferFlash.ok) {
        const tracking = trackTransferPurchase({ db, env: context.env, orderId: found.order.id })
          .catch(error => console.error('[panel] falló el envío de la compra', { error: error?.name || 'Error' }));
        if (typeof context.waitUntil === 'function') context.waitUntil(tracking);
        else await tracking;
      }
      const fresh = await loadOrder(db, found.order.public_code) || found;
      return htmlResponse(orderPage(fresh, { pickup, transferFlash }), { status: transferFlash.ok ? 200 : 422 });
    }

    const form = await request.formData();
    const flash = await sendNotice({
      sendTrackedEmail,
      db,
      env: context.env,
      order: found.order,
      kind: cleanString(form.get('kind')),
      pickup,
    });
    // Se recarga el pedido para que el historial y el estado de los botones
    // muestren el aviso que se acaba de mandar, no el de antes.
    const fresh = await loadOrder(db, found.order.public_code) || found;
    return htmlResponse(orderPage(fresh, { pickup, flash }), { status: flash.ok ? 200 : 422 });
  }

  if (path !== '/panel') return new Response('Not Found', { status: 404 });
  if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });

  if (!(await hasValidSession(request, await deriveSessionSecret(config.password)))) {
    return htmlResponse(loginPage({
      siteKey: cleanString(context.env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY),
      ir: destinoDe(url.searchParams.get('ir')),
    }));
  }
  const ir = destinoDe(url.searchParams.get('ir'));
  if (ir) return redirectToPanel({}, ir);

  const data = await loadPanelData(context);
  return htmlResponse(dashboardPage(data));
}

/**
 * functions/_shared/utu-app.js
 *
 * Página de /panel/utu: HTML, estilos y la aplicación del navegador.
 *
 * `appCliente` corre en el navegador: se manda como texto (toString) junto con
 * la lógica compartida de utu-logica.js. Igual que crearLogica, no puede usar
 * nada de afuera de su propio cuerpo.
 */
import { crearLogica } from './utu-logica.js';

export function appCliente(L) {
  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal');
  const $toast = document.getElementById('toast');
  const params = new URLSearchParams(location.search);
  const S = {
    id: params.get('adj') || 'oc-cd-2026-0313',
    base: null, doc: null, version: 0, actualizado: null,
    quien: localStorage.getItem('utu_quien') || '',
    abiertos: new Set(JSON.parse(sessionStorage.getItem('utu_abiertos') || '[]')),
    cola: [], enviando: false, red: 'ok', borradores: {}, provExtra: {}, renderPendiente: false,
    adjudicaciones: [],
  };
  const API = p => `/panel/utu/api/${p}?id=${encodeURIComponent(S.id)}`;
  const clon = x => JSON.parse(JSON.stringify(x));
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo' }).format(new Date());
  const fecha = iso => { if (!iso) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };
  const fechaHora = iso => {
    if (!iso) return '';
    const p = Object.fromEntries(new Intl.DateTimeFormat('es-UY', { timeZone: 'America/Montevideo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  };
  const pesos = n => (n == null || n === '' ? '—' : `$ ${Math.round(Number(n)).toLocaleString('es-UY')}`);
  const euros = n => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
  const nombreU = id => (L.USUARIOS.find(u => u.id === id) || {}).nombre || '';
  const PLURAL = { reservado: 'reservados', pedido: 'pedidos', pagado: 'pagados', preparacion: 'en preparación', despachado: 'despachados', recibido_es: 'en España', transito_uy: 'en tránsito', recibido_uy: 'en Uruguay', separado: 'separados', cancel_sol: 'cancelación pedida', cancelado: 'cancelados', reemb_pend: 'reembolso pendiente', reembolsado: 'reembolsados', entregado: 'entregados' };
  const NIVEL_TXT = { rojo: 'Problema', amarillo: 'Pendiente', verde: 'Resuelto', azul: 'Respaldo', gris: 'Sin movimiento' };

  function toast(texto) {
    $toast.textContent = texto;
    $toast.classList.add('ver');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => $toast.classList.remove('ver'), 2600);
  }

  async function api(ruta, { method = 'GET', body } = {}) {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), 20000);
    const res = await fetch(API(ruta), {
      method, credentials: 'same-origin', signal: corte.signal,
      headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {},
      body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
    });
    clearTimeout(reloj);
    if (res.status === 401) { location.href = '/panel'; throw new Error('sin_sesion'); }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  // ── Guardado: cada cambio es una función que se aplica sobre la última
  // versión del servidor. Si otra persona guardó antes, se reaplica encima.
  function recomponer() {
    S.doc = clon(S.base);
    for (const item of S.cola) item.fn(S.doc, item.cuando);
  }

  function mutar(descripcion, fn) {
    if (!S.quien) { pedirQuien(); return; }
    const item = { descripcion, fn, cuando: new Date().toISOString() };
    fn(S.doc, item.cuando);
    S.cola.push(item);
    render();
    procesar();
  }

  async function procesar() {
    if (S.enviando) return;
    S.enviando = true;
    pintarRed();
    while (S.cola.length) {
      const item = S.cola[0];
      const doc = clon(S.base);
      item.fn(doc, item.cuando);
      let r;
      try {
        r = await api('cambio', { method: 'POST', body: { version: S.version, doc, descripcion: item.descripcion, quien: S.quien } });
      } catch {
        r = { status: 0, data: {} };
      }
      if (r.status === 200) {
        S.base = r.data.doc; S.version = r.data.version; S.actualizado = r.data.actualizado;
        S.cola.shift(); S.red = 'ok';
      } else if (r.status === 409 && r.data.doc) {
        S.base = r.data.doc; S.version = r.data.version; S.actualizado = r.data.actualizado;
      } else if (r.status === 0 || r.status >= 500) {
        S.red = 'error'; pintarRed();
        await new Promise(ok => setTimeout(ok, 4000));
      } else {
        S.cola.shift();
        toast(`No se pudo guardar: ${(r.data && r.data.error) || r.status}`);
      }
    }
    S.enviando = false;
    recomponer();
    renderSiSePuede();
  }

  function mostrarError(detalle) {
    $app.innerHTML = `<div class="vacio"><h1>No pudimos abrir la página.</h1><p class="muted">${esc(detalle)}</p><p><button type="button" class="btn" data-a="recargar">Probar de nuevo</button> <a class="btn sec" href="/panel">Volver al panel</a></p></div>`;
  }

  async function cargar() {
    let r;
    try { r = await api('estado'); } catch (e) { mostrarError(e && e.name === 'AbortError' ? 'El servidor tardó demasiado en responder.' : 'Revisá la conexión a internet.'); return; }
    if (r.status >= 500 || (r.status !== 200 && r.status !== 404)) { mostrarError(`El servidor respondió con un error (${r.status}${r.data && r.data.error ? `: ${r.data.error}` : ''}).`); return; }
    if (r.status !== 200) { $app.innerHTML = `<div class="vacio"><h1>No encontramos esta adjudicación.</h1><p><a href="/panel/utu">Volver a UTU 313</a></p></div>`; return; }
    S.base = r.data.doc; S.version = r.data.version; S.actualizado = r.data.actualizado;
    recomponer();
    try { render(); } catch (e) { mostrarError(`Error al mostrar los datos: ${e && e.message}`); }
  }

  async function sondear() {
    if (document.hidden || S.enviando || S.cola.length || !S.base) return;
    try {
      const r = await api('version');
      if (r.status === 200 && r.data.version > S.version) {
        const e = await api('estado');
        if (e.status === 200 && !S.cola.length) {
          const quien = e.data.actualizado && e.data.actualizado.quien;
          S.base = e.data.doc; S.version = e.data.version; S.actualizado = e.data.actualizado;
          recomponer();
          renderSiSePuede();
          if (quien && quien !== nombreU(S.quien)) toast(`${quien} actualizó la información`);
        }
      }
      if (S.red !== 'ok') { S.red = 'ok'; pintarRed(); }
    } catch {
      S.red = 'error'; pintarRed();
    }
  }

  function renderSiSePuede() {
    const a = document.activeElement;
    if (a && $app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'button') { S.renderPendiente = true; pintarRed(); return; }
    render();
  }

  function pintarRed() {
    const el = document.getElementById('red');
    if (!el) return;
    let txt; let cls;
    if (S.red === 'error') { txt = 'Sin conexión · reintentando'; cls = 'rojo'; }
    else if (S.cola.length || S.enviando) { txt = 'Guardando…'; cls = 'amarillo'; }
    else { txt = 'Guardado'; cls = 'verde'; }
    el.className = `red ${cls}`;
    el.innerHTML = `<i></i>${txt}`;
  }

  // ── Vista ───────────────────────────────────────────────────────────────
  const abierto = k => (S.abiertos.has(k) ? ' open' : '');
  const det = (k, resumen, cuerpo, cls = '') => `<details class="det ${cls}" data-k="${esc(k)}"${abierto(k)}><summary>${resumen}</summary><div class="det-c">${cuerpo}</div></details>`;

  function colorEjemplar(e, a) {
    if (!L.activo(e)) return 'gris';
    if (e.conflicto || e.estado === 'cancel_sol') return 'rojo';
    if (e.estado === 'reservado' && a.exceso > 0) return 'azul';
    if (L.FIRMES.has(e.estado)) return 'verde';
    return 'amarillo';
  }

  function resumenEstados(lista) {
    const c = {};
    for (const e of lista) c[e.estado] = (c[e.estado] || 0) + 1;
    return Object.entries(c).map(([s, n]) => `${n} ${n === 1 ? L.ESTADO_TXT[s].toLowerCase() : PLURAL[s]}`).join(' · ');
  }

  function vistaProveedores(t, a) {
    const ej = S.doc.ejemplares.filter(e => e.tituloId === t.id);
    const ids = new Set([...L.PRINCIPALES, ...ej.map(e => e.prov), ...(S.provExtra[t.id] || [])]);
    const filas = [...ids].map(p => {
      const suyos = ej.filter(e => e.prov === p);
      const vig = suyos.filter(L.activo);
      const n = vig.length;
      const opciones = [0, 1, 2];
      if (n > 2) opciones.push(n);
      const respaldo = vig.some(e => e.estado === 'reservado') && a.exceso > 0;
      const inactivos = suyos.length - n;
      const sub = [resumenEstados(vig), inactivos ? `${inactivos} sin efecto` : '', respaldo ? 'respaldo' : ''].filter(Boolean).join(' · ') || 'sin ejemplares';
      return `<div class="prov${n ? '' : ' cero'}">
        <div class="pn"><b>${esc(L.provNombre(p))}</b><small class="${respaldo ? 't-azul' : ''}">${esc(sub)}</small></div>
        <div class="seg" role="group" aria-label="Cantidad en ${esc(L.provNombre(p))}">${opciones.map(o => `<button type="button" data-a="cant" data-t="${t.id}" data-p="${p}" data-n="${o}" class="${o === n ? 'on' : ''}" aria-pressed="${o === n}">${o}</button>`).join('')}</div>
      </div>`;
    }).join('');
    const libres = L.PROVEEDORES.filter(p => !ids.has(p.id));
    const agregar = libres.length ? `<label class="mas-prov"><span>+ Otro proveedor</span><select data-a="otro-prov" data-t="${t.id}"><option value="">Elegir…</option>${libres.map(p => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></label>` : '';
    return `<div class="provs">${filas}</div>${agregar}`;
  }

  function vistaVerificacion(t, a) {
    return `<div class="verif"><span class="lbl">Verificación</span>${L.USUARIOS.map(u => {
      const c = t.checks && t.checks[u.id];
      const ok = a.validos[u.id];
      const vieja = c && !ok;
      const mio = S.quien === u.id;
      const titulo = ok ? `Verificó ${fechaHora(c.cuando)}` : vieja ? `Verificó otra versión: ${c.firma}` : mio ? 'Marcar como verificado' : `Lo marca ${u.nombre}`;
      return `<button type="button" class="chk${ok ? ' on' : ''}${vieja ? ' vieja' : ''}" data-a="check" data-t="${t.id}" data-u="${u.id}" ${mio ? '' : 'disabled'} title="${esc(titulo)}" aria-pressed="${ok}">
        <span class="box">${ok ? '✓' : ''}</span><span><b>${u.nombre}</b><small>${ok ? esc(fechaHora(c.cuando)) : vieja ? 'cambió desde que verificó' : 'sin verificar'}</small></span></button>`;
    }).join('')}</div>`;
  }

  function vistaEjemplares(t, a) {
    const ej = S.doc.ejemplares.filter(e => e.tituloId === t.id);
    if (!ej.length) return '<p class="muted">Sin ejemplares cargados.</p>';
    return ej.map(e => {
      const ped = S.doc.pedidos.find(p => p.id === e.pedidoId);
      const ult = (e.hist || []).slice(-3).reverse().map(h => `${esc(L.ESTADO_TXT[h.estado] || h.estado)} · ${esc(h.quien)} · ${esc(fechaHora(h.cuando))}${h.nota ? ` · ${esc(h.nota)}` : ''}`).join('<br>');
      const color = colorEjemplar(e, a);
      return `<div class="ej c-${color}">
        <div class="ej-a"><span class="dot"></span><div><b>${esc(L.provNombre(e.prov))}</b>${ped ? ` <span class="muted">· ${esc(ped.codigo)}</span>` : ''}<small class="muted">${ult}</small></div></div>
        <div class="ej-b">
          <select data-a="estado" data-e="${e.id}" aria-label="Estado">${L.ESTADOS.map(s => `<option value="${s.id}"${s.id === e.estado ? ' selected' : ''}>${esc(s.txt)}</option>`).join('')}</select>
          ${e.estado === 'reservado' ? `<label class="fs">${e.prov === 'celesa' ? 'Expedición' : 'Fecha de servicio'}<input type="date" data-a="fecha" data-e="${e.id}" value="${esc(e.fechaServicio)}"></label>` : ''}
        </div>
        ${e.conflicto ? `<div class="conf"><p>${esc(e.conflicto)}</p><button type="button" class="btn sm" data-a="aclarado" data-e="${e.id}">Ya está aclarado</button></div>` : ''}
      </div>`;
    }).join('');
  }

  function vistaComentarios(t) {
    const com = (t.comentarios || []).map(c => `<div class="com"><b>${esc(c.quien)}</b> <span class="muted">${esc(fechaHora(c.cuando))}</span><p>${esc(c.texto)}</p></div>`).join('') || '<p class="muted">Sin comentarios.</p>';
    const adj = (t.adjuntos || []).map(x => `<a class="adj" href="/panel/utu/adjunto/${encodeURIComponent(x.id)}" target="_blank" rel="noopener">${x.tipo === 'application/pdf' ? 'PDF' : 'Foto'} · ${esc(x.nombre)} <span class="muted">${esc(x.quien)} · ${esc(fechaHora(x.cuando))}</span></a>`).join('');
    const k = `c-${t.id}`;
    return `${com}
      <div class="escribir"><textarea data-draft="${k}" rows="2" placeholder="Escribir un comentario">${esc(S.borradores[k] || '')}</textarea><button type="button" class="btn" data-a="comentar" data-t="${t.id}">Guardar</button></div>
      <div class="adjs">${adj}<label class="btn sec"><input type="file" accept="image/*,application/pdf" data-a="adjuntar" data-t="${t.id}" hidden>Adjuntar comprobante</label></div>`;
  }

  function vistaTitulo(t, a) {
    const resp = `<label class="resp">Responsable<select data-a="resp" data-t="${t.id}"><option value="">Nadie</option>${L.USUARIOS.map(u => `<option value="${u.id}"${t.responsable === u.id ? ' selected' : ''}>${u.nombre}</option>`).join('')}</select></label>`;
    const nCom = (t.comentarios || []).length; const nAdj = (t.adjuntos || []).length;
    return `<article class="tcard n-${a.nivel}" id="t-${t.id}">
      <header class="th">
        <span class="badge n-${a.nivel}">${NIVEL_TXT[a.nivel]}</span>
        <h3><span class="num">${esc(t.n || '')}</span>${esc(t.titulo)}</h3>
        <div class="isbn"><code>${esc(t.isbn)}</code><button type="button" class="btn sm sec" data-a="isbn" data-v="${esc(t.isbn)}">Copiar ISBN</button></div>
      </header>
      <div class="cuenta"><div><small>Necesitamos</small><b>${a.nec}</b></div><div><small>Tenemos</small><b class="${a.exceso ? 't-rojo' : a.faltan ? 't-rojo' : ''}">${a.total}</b></div><div><small>En la mano</small><b>${a.firmes}</b></div><div><small>En Uruguay</small><b>${a.enUy}</b></div>${resp}</div>
      <div class="accion n-${a.nivel}"><small>Acción recomendada</small><p>${esc(a.accion)}</p></div>
      ${t.nota ? `<p class="nota">${esc(t.nota)}</p>` : ''}
      ${t.alternativa ? `<p class="nota alt"><b>Alternativa de emergencia:</b> ${esc(t.alternativa)}</p>` : ''}
      ${vistaProveedores(t, a)}
      <div class="regs"><span class="lbl">Registrar</span>${[['compra', 'Compra'], ['expedicion', 'Expedición'], ['recepcion', 'Recepción'], ['cancelacion', 'Cancelación'], ['reembolso', 'Reembolso']].map(([k, txt]) => `<button type="button" class="btn sec" data-a="reg" data-t="${t.id}" data-k="${k}">${txt}</button>`).join('')}</div>
      ${vistaVerificacion(t, a)}
      ${det(`ej-${t.id}`, `Ejemplares y estados <span class="muted">(${S.doc.ejemplares.filter(e => e.tituloId === t.id).length})</span>`, vistaEjemplares(t, a))}
      ${det(`com-${t.id}`, `Comentarios y comprobantes <span class="muted">(${nCom} · ${nAdj})</span>`, vistaComentarios(t))}
      ${det(`mas-${t.id}`, 'Más', `<p class="muted">Venta adjudicada por los ${a.nec}: <b>${pesos(t.ventaUYU)}</b></p><button type="button" class="btn sec peligro" data-a="quitar-titulo" data-t="${t.id}">Quitar este título</button>`)}
    </article>`;
  }

  function filaCubierto(t, a) {
    const chips = Object.entries(a.porProv).map(([p, n]) => `<span class="chip">${esc(L.provNombre(p))} ${n}</span>`).join('');
    const checks = L.USUARIOS.map(u => `<span class="mini${a.validos[u.id] ? ' on' : ''}" title="${u.nombre}">${u.nombre[0]}</span>`).join('');
    return det(`f-${t.id}`, `<span class="dot n-${a.nivel}"></span><span class="ft"><b>${esc(t.n || '')}. ${esc(t.titulo)}</b><span class="chips">${chips}<span class="muted">${esc(a.accion)}</span></span></span><span class="minis">${checks}</span>`, vistaTitulo(t, a), 'fila');
  }

  function kpi(etq, valor, sub, cls = '') {
    return `<div class="kpi ${cls}"><small>${etq}</small><b>${valor}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  }
  function barra(etq, n, total, cls) {
    const pct = total ? Math.round((n / total) * 100) : 0;
    return `<div class="barra"><div class="bl"><span>${etq}</span><b>${n} de ${total}</b></div><div class="bt"><i class="${cls}" style="width:${pct}%"></i></div></div>`;
  }

  function render() {
    if (!S.doc) return;
    S.renderPendiente = false;
    const doc = S.doc;
    const A = L.analizar(doc, hoy());
    const k = A.kpi;
    const m = doc.meta;
    const provSub = p => resumenEstados(doc.ejemplares.filter(e => e.prov === p && L.activo(e))) || 'sin ejemplares';
    const problemas = A.titulos.filter(x => x.a.problema);
    const resto = A.titulos.filter(x => !x.a.problema);
    let titular;
    if (!doc.titulos.length) titular = 'Cargá los títulos de la adjudicación para empezar.';
    else if (k.sinCobertura) titular = `Faltan ${L.plural(k.sinCobertura, 'ejemplar', 'ejemplares')} por conseguir.`;
    else if (k.entregados >= k.necesarios) titular = `Entregados los ${k.necesarios} ejemplares.`;
    else titular = `Los ${k.necesarios} ejemplares están cubiertos.${k.duplicados ? ` Hay ${L.plural(k.duplicados, 'posible duplicado', 'posibles duplicados')} por resolver.` : ''}`;
    const nivelHero = k.sinCobertura || problemas.length ? 'rojo' : k.entregados >= k.necesarios ? 'verde' : 'amarillo';
    const preguntas = [
      ['¿Qué falta comprar?', A.respuestas.comprar], ['¿Qué cancelamos?', A.respuestas.cancelar],
      ['¿Qué está duplicado?', A.respuestas.duplicado], ['¿Qué proveedor tiene cada libro?', A.respuestas.proveedores],
      ['¿Qué hay que reclamar?', A.respuestas.reclamar], ['¿Quién está en cada asunto?', A.respuestas.quien],
      ['¿Cuántos recibimos?', A.respuestas.recibidos], ['¿Cumplimos con UTU?', A.respuestas.cumplir],
    ];
    const pp = k.porProv;
    const tareas = doc.tareas.map(tk => `<div class="tarea${tk.hecha ? ' hecha' : ''}">
        <button type="button" class="tbox" data-a="tarea" data-k="${tk.id}" aria-pressed="${Boolean(tk.hecha)}">${tk.hecha ? '✓' : ''}</button>
        <div class="tt"><span>${esc(tk.texto)}</span>${tk.hecha ? `<small class="muted">Hecho por ${esc(tk.hecha.quien)} · ${esc(fechaHora(tk.hecha.cuando))}</small>` : ''}</div>
        <select data-a="tarea-resp" data-k="${tk.id}" aria-label="Responsable"><option value="">Nadie</option>${L.USUARIOS.map(u => `<option value="${u.id}"${tk.responsable === u.id ? ' selected' : ''}>${u.nombre}</option>`).join('')}</select>
      </div>`).join('');

    $app.innerHTML = `
    <header class="top">
      <a class="volver" href="/panel">Panel</a>
      <div class="top-t"><b>${esc(m.nombre)}</b><span class="muted">${esc(m.ordenCompra || '')}</span></div>
      <span id="red" class="red"></span>
      <button type="button" class="yo" data-a="quien">${S.quien ? esc(nombreU(S.quien)) : 'Elegir quién sos'}</button>
    </header>

    <section class="hero n-${nivelHero}">
      <p class="kicker">${esc(m.organismo)} · entrega hasta el ${esc(fecha(m.fechaLimite)) || '—'}${S.actualizado ? ` · última modificación: ${esc(S.actualizado.quien)}, ${esc(fechaHora(S.actualizado.cuando))}` : ''}</p>
      <h1>${esc(titular)}</h1>
      <div class="barras">
        ${barra('Cubiertos', k.cubiertos, k.necesarios, 'b-azul')}
        ${barra('Recibidos en Uruguay', k.enUy, k.necesarios, 'b-verde')}
        ${barra('Entregados a UTU', k.entregados, k.necesarios, 'b-verde')}
        ${barra('Títulos verificados por los tres', k.verificados, doc.titulos.length, 'b-gris')}
      </div>
    </section>

    <section class="kpis">
      ${kpi('Necesarios', k.necesarios, `${doc.titulos.length} títulos`)}
      ${kpi('Celesa', pp.celesa || 0, provSub('celesa'))}
      ${kpi('Arnoia', pp.arnoia || 0, provSub('arnoia'))}
      ${kpi('Stock propio', pp.propio || 0, provSub('propio'))}
      ${k.extras ? kpi('Compras adicionales', k.extras, L.PROVEEDORES.filter(p => !L.PRINCIPALES.includes(p.id) && pp[p.id]).map(p => `${p.nombre} ${pp[p.id]}`).join(' · ')) : ''}
      ${kpi('Posibles duplicados', k.duplicados, k.duplicados ? 'resolver' : 'ninguno', k.duplicados ? 'k-rojo' : 'k-verde')}
      ${kpi('Sin cobertura', k.sinCobertura, k.sinCobertura ? 'conseguir' : 'todo cubierto', k.sinCobertura ? 'k-rojo' : 'k-verde')}
      ${kpi('Días restantes', k.dias == null ? '—' : k.dias, fecha(m.fechaLimite), k.dias != null && k.dias <= 10 ? 'k-rojo' : 'k-amarillo')}
    </section>

    <section class="respuestas">${preguntas.map(([q, r]) => `<div class="rp"><small>${q}</small><p>${esc(r)}</p></div>`).join('')}</section>

    <section class="bloque">
      <h2>Para resolver <span class="muted">${problemas.length}</span></h2>
      ${problemas.length ? problemas.map(x => vistaTitulo(x.t, x.a)).join('') : '<p class="ok-msg">No hay problemas abiertos.</p>'}
    </section>

    ${A.alertas.length ? `<section class="bloque"><h2>Alertas <span class="muted">${A.alertas.length}</span></h2><ul class="alertas">${A.alertas.map(al => `<li class="n-${al.nivel}"${al.tituloId ? ` data-a="ir" data-t="${al.tituloId}"` : ''}><span class="dot n-${al.nivel}"></span>${esc(al.texto)}</li>`).join('')}</ul></section>` : ''}

    ${doc.tareas.length ? `<section class="bloque"><h2>Qué resolver ahora <span class="muted">${doc.tareas.filter(x => x.hecha).length} de ${doc.tareas.length} hechas</span></h2><div class="tareas">${tareas}</div></section>` : ''}

    <section class="bloque">
      ${det('cubiertos', `<h2>Libros cubiertos <span class="muted">${resto.length}</span></h2>`, resto.map(x => filaCubierto(x.t, x.a)).join('') || '<p class="muted">Ninguno todavía.</p>', 'grande')}
      ${det('pedidos', `<h2>Pedidos a proveedores <span class="muted">${doc.pedidos.length}</span></h2>`, vistaPedidos(), 'grande')}
      ${det('dinero', '<h2>Dinero</h2>', vistaDinero(A), 'grande')}
      ${det('orden', '<h2>Datos de la orden y otras adjudicaciones</h2>', vistaOrden(), 'grande')}
    </section>

    <footer class="pie">
      <div class="pie-b">
        <button type="button" class="btn sec" data-a="historial">Historial y deshacer</button>
        <button type="button" class="btn sec" data-a="exp-xlsx">Excel</button>
        <button type="button" class="btn sec" data-a="exp-pdf">PDF</button>
        <button type="button" class="btn sec" data-a="exp-json">Copia JSON</button>
        <label class="btn sec"><input type="file" accept="application/json,.json" data-a="restaurar" hidden>Restaurar copia</label>
      </div>
      <p class="muted">Esta página registra y recomienda. Las compras, reservas y cancelaciones se hacen siempre a mano en cada proveedor.</p>
    </footer>`;
    pintarRed();
  }

  function vistaPedidos() {
    return S.doc.pedidos.map(p => {
      const ej = S.doc.ejemplares.filter(e => e.pedidoId === p.id);
      const vig = ej.filter(L.activo);
      const enlaces = (p.enlaces || (p.enlace ? [['Abrir en la web', p.enlace]] : [])).map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(' · ');
      const crono = (p.cronologia || []).length ? `<ol class="crono">${p.cronologia.map(c => `<li><b>${esc(c.hora)}</b> ${esc(c.texto)}</li>`).join('')}</ol>` : '';
      const seg = p.seguimiento ? `<p>Seguimiento ${esc(p.seguimiento.transportista)}: <a href="${esc(p.seguimiento.url)}" target="_blank" rel="noopener">${esc(p.seguimiento.referencia)}</a></p>` : '';
      const pend = (p.pendientes || []).length ? `<p class="muted">Pendiente: ${p.pendientes.map(esc).join(' · ')}</p>` : '';
      return `<div class="pedido">
        <div class="ph"><b>${esc(L.provNombre(p.prov))}</b><span>${esc(p.codigo)}</span><span class="muted">${esc(fecha(p.fecha))}</span><span class="muted">${vig.length} vigentes</span>${p.importeEUR != null ? `<b class="imp">${euros(p.importeEUR)}</b>` : ''}</div>
        <p>${esc(p.detalle || '')}</p>${seg}${crono}${pend}
        <div class="pf"><label>Estado<input data-a="ped" data-f="estado" data-p="${p.id}" value="${esc(p.estado)}"></label><label>Nota<input data-a="ped" data-f="nota" data-p="${p.id}" value="${esc(p.nota || '')}" placeholder="Agregar nota"></label></div>
        ${enlaces ? `<p class="links">${enlaces}</p>` : ''}
      </div>`;
    }).join('') || '<p class="muted">Sin pedidos cargados. Se crean al registrar una compra.</p>';
  }

  function vistaDinero() {
    const e = S.doc.economia || {};
    const tc = Number(e.tipoCambio) || 0;
    const uy = n => (tc && n != null ? ` <span class="muted">≈ ${pesos(n * tc)}</span>` : '');
    const reservas = S.doc.pedidos.filter(p => !p.compra && p.importeEUR != null);
    const compras = S.doc.pedidos.filter(p => p.compra && p.importeEUR != null);
    const totalCompras = compras.reduce((s, p) => s + Number(p.importeEUR), 0);
    const filas = [
      ['Venta adjudicada', pesos(S.doc.meta.importeUYU)],
      e.estimacionUYU != null ? ['Estimación original de compra con flete', `${pesos(e.estimacionUYU)} <span class="muted">${esc(e.estimacionNota || '')}</span>`] : null,
      ...reservas.map(p => [`Reserva ${L.provNombre(p.prov)} ${p.codigo}`, euros(p.importeEUR) + uy(p.importeEUR)]),
      ...compras.map(p => [`Compra ${L.provNombre(p.prov)} ${p.codigo}`, euros(p.importeEUR) + uy(p.importeEUR)]),
      compras.length ? ['<b>Total compras externas realizadas</b>', `<b>${euros(totalCompras)}</b>${uy(totalCompras)}`] : null,
    ].filter(Boolean);
    return `<table class="tabla">${filas.map(([a, b]) => `<tr><td>${a}</td><td class="r">${b}</td></tr>`).join('')}</table>
      <label class="tc">Tipo de cambio (pesos por euro)<input type="number" step="0.01" min="0" data-a="tc" value="${esc(e.tipoCambio || '')}" placeholder="Ej. 46,50"></label>
      ${(e.faltan || []).length ? `<p class="muted">Todavía falta: ${e.faltan.map(esc).join(' · ')}.</p><p class="muted">Sin estos datos no calculamos la ganancia definitiva.</p>` : ''}`;
  }

  function vistaOrden() {
    const m = S.doc.meta;
    const campo = (f, etq, tipo = 'text') => `<label>${etq}<input type="${tipo}" data-a="meta" data-f="${f}" value="${esc(m[f] == null ? '' : m[f])}"></label>`;
    const otras = S.adjudicaciones.map(x => `<a class="chip${x.id === S.id ? ' on' : ''}" href="/panel/utu?adj=${encodeURIComponent(x.id)}">${esc(x.nombre)}</a>`).join('');
    return `<div class="meta">
      ${campo('nombre', 'Nombre')}${campo('organismo', 'Organismo')}${campo('compra', 'Compra directa')}${campo('ordenCompra', 'Orden de compra')}
      ${campo('fecha', 'Fecha', 'date')}${campo('importeUYU', 'Importe adjudicado (UYU)', 'number')}${campo('plazo', 'Plazo de entrega')}${campo('fechaLimite', 'Fecha límite', 'date')}
      ${campo('pago', 'Condiciones de pago')}${campo('impuestos', 'Impuestos')}${campo('lugar', 'Lugar de entrega')}${campo('direccion', 'Dirección')}
    </div>
    <label class="ancho">Notas<textarea data-a="meta" data-f="nota" rows="3">${esc(m.nota || '')}</textarea></label>
    <h3>Agregar título</h3>
    <form class="form-linea" data-form="titulo">
      <input name="titulo" placeholder="Título" required><input name="isbn" placeholder="ISBN" inputmode="numeric" required>
      <input name="necesarios" type="number" min="1" value="2" aria-label="Ejemplares necesarios"><input name="venta" type="number" min="0" placeholder="Venta UYU">
      <button class="btn">Agregar</button>
    </form>
    <h3>Adjudicaciones</h3>
    <p class="chips">${otras || '<span class="muted">Cargando…</span>'}</p>
    <form class="form-linea" data-form="nueva">
      <input name="nombre" placeholder="Nombre, ej. UTU 420" required><input name="ordenCompra" placeholder="Orden de compra" required>
      <input name="organismo" placeholder="Organismo"><input name="fechaLimite" type="date" aria-label="Fecha límite">
      <button class="btn">Crear adjudicación nueva</button>
    </form>`;
  }

  // ── Diálogos ────────────────────────────────────────────────────────────
  function abrirModal(html) {
    $modal.innerHTML = `<div class="m-fondo" data-a="cerrar"></div><div class="m-caja" role="dialog" aria-modal="true">${html}</div>`;
    $modal.classList.add('ver');
    const f = $modal.querySelector('input,button,select,textarea');
    if (f) f.focus();
  }
  function cerrarModal() { $modal.classList.remove('ver'); $modal.innerHTML = ''; }

  function pedirQuien() {
    abrirModal(`<h2>¿Quién sos?</h2><p class="muted">Queda guardado en este dispositivo. Cada cambio y cada verificación llevan tu nombre.</p>
      <div class="quienes">${L.USUARIOS.map(u => `<button type="button" class="q${S.quien === u.id ? ' on' : ''}" data-a="soy" data-u="${u.id}"><b>${u.nombre}</b><small>${u.rol}</small></button>`).join('')}</div>`);
  }

  const REG = {
    compra: { titulo: 'Registrar compra', estados: [['pagado', 'Pagado'], ['pedido', 'Pedido sin pagar']] },
    expedicion: { titulo: 'Registrar expedición', estados: [['despachado', 'Despachado'], ['preparacion', 'En preparación']], filtro: e => L.activo(e) && !L.FIRMES.has(e.estado) && e.estado !== 'despachado' },
    recepcion: { titulo: 'Registrar recepción', estados: [['recibido_es', 'Recibido en España'], ['transito_uy', 'En tránsito a Uruguay'], ['recibido_uy', 'Recibido en Uruguay'], ['entregado', 'Entregado a UTU']], filtro: L.activo },
    cancelacion: { titulo: 'Registrar cancelación', estados: [['cancel_sol', 'Cancelación solicitada'], ['cancelado', 'Cancelado']], filtro: e => L.activo(e) },
    reembolso: { titulo: 'Registrar reembolso', estados: [['reemb_pend', 'Reembolso pendiente'], ['reembolsado', 'Reembolsado']], filtro: e => e.estado !== 'reembolsado' },
  };

  function abrirRegistro(tituloId, tipo) {
    if (!S.quien) { pedirQuien(); return; }
    const t = S.doc.titulos.find(x => x.id === tituloId);
    const cfg = REG[tipo];
    const radios = cfg.estados.map(([v, txt], i) => `<label class="radio"><input type="radio" name="estado" value="${v}"${i === 0 ? ' checked' : ''}><span>${txt}</span></label>`).join('');
    let cuerpo;
    if (tipo === 'compra') {
      const provs = L.PROVEEDORES.filter(p => p.id !== 'propio');
      cuerpo = `<label>Proveedor<select name="prov">${provs.map(p => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></label>
        <div class="fila2"><label>Cantidad<select name="cant"><option>1</option><option>2</option><option>3</option></select></label><label>Importe total (€)<input name="importe" type="number" step="0.01" min="0" placeholder="0,00"></label></div>
        <label>Número de pedido<input name="codigo" placeholder="Ej. 81393j2i86"></label>
        <div class="radios">${radios}</div>`;
    } else {
      const lista = S.doc.ejemplares.filter(e => e.tituloId === tituloId && cfg.filtro(e));
      if (!lista.length) cuerpo = '<p class="muted">No hay ejemplares para registrar esto.</p>';
      else cuerpo = `<p class="muted">¿Qué ejemplares?</p><div class="ejs">${lista.map(e => {
        const ped = S.doc.pedidos.find(p => p.id === e.pedidoId);
        return `<label class="radio"><input type="checkbox" name="ej" value="${e.id}"><span><b>${esc(L.provNombre(e.prov))}</b> · ${esc(L.ESTADO_TXT[e.estado])}${ped ? ` · ${esc(ped.codigo)}` : ''}</span></label>`;
      }).join('')}</div><div class="radios">${radios}</div>`;
    }
    abrirModal(`<form data-form="reg" data-t="${tituloId}" data-k="${tipo}"><h2>${cfg.titulo}</h2><p class="muted">${esc(t.titulo)}</p>${cuerpo}
      <label>Nota (opcional)<input name="nota" placeholder="${tipo === 'expedicion' ? 'Transportista y número de seguimiento' : 'Detalle'}"></label>
      <div class="m-b"><button type="button" class="btn sec" data-a="cerrar">Cancelar</button><button class="btn">Guardar</button></div></form>`);
  }

  function guardarRegistro(form) {
    const tituloId = form.dataset.t; const tipo = form.dataset.k;
    const fd = new FormData(form);
    const estado = fd.get('estado'); const nota = String(fd.get('nota') || '').trim();
    const t = S.doc.titulos.find(x => x.id === tituloId);
    const quien = nombreU(S.quien);
    if (tipo === 'compra') {
      const prov = fd.get('prov'); const cant = Number(fd.get('cant')) || 1;
      const codigo = String(fd.get('codigo') || '').trim(); const importe = fd.get('importe') === '' ? null : Number(fd.get('importe'));
      const ids = Array.from({ length: cant }, () => L.nuevoId('e'));
      const pedNuevo = L.nuevoId('p');
      mutar(`Compra: ${cant} de «${t.titulo}» en ${L.provNombre(prov)}${codigo ? ` (${codigo})` : ''}`, (d, cuando) => {
        let ped = codigo ? d.pedidos.find(p => p.prov === prov && p.codigo === codigo) : null;
        if (!ped) {
          ped = { id: pedNuevo, prov, codigo: codigo || 'Sin número', fecha: cuando.slice(0, 10), importeEUR: importe, compra: true, estado: estado === 'pagado' ? 'Pagado' : 'Pedido', detalle: `«${t.titulo}» ×${cant}`, nota };
          d.pedidos.push(ped);
        }
        for (const id of ids) {
          const e = { id, tituloId, prov, pedidoId: ped.id, estado, fechaServicio: '', conflicto: '', nota, creado: cuando, hist: [] };
          L.marcaEstado(e, estado, quien, cuando, nota || 'Compra registrada');
          d.ejemplares.push(e);
        }
      });
      cerrarModal();
      return;
    }
    const ids = fd.getAll('ej');
    if (!ids.length) { toast('Elegí al menos un ejemplar'); return; }
    if (tipo === 'cancelacion') {
      const prueba = clon(S.doc);
      for (const e of prueba.ejemplares) if (ids.includes(e.id)) e.estado = estado;
      const tt = prueba.titulos.find(x => x.id === tituloId);
      const a = L.analizarTitulo(prueba, tt);
      if (a.faltan > 0 && !confirm(`Con esta cancelación «${t.titulo}» queda sin cobertura: faltarían ${a.faltan}. ¿Registrarla igual?`)) return;
    }
    mutar(`${REG[tipo].titulo.replace('Registrar ', '').replace(/^./, c => c.toUpperCase())}: ${ids.length} de «${t.titulo}» → ${L.ESTADO_TXT[estado]}`, (d, cuando) => {
      for (const e of d.ejemplares) if (ids.includes(e.id)) L.marcaEstado(e, estado, quien, cuando, nota);
    });
    cerrarModal();
  }

  async function abrirHistorial() {
    abrirModal('<h2>Historial</h2><p class="muted">Cargando…</p>');
    const r = await api('historial');
    const cambios = (r.data && r.data.cambios) || [];
    abrirModal(`<h2>Historial</h2><p class="muted">Cada cambio guarda cómo estaba todo antes. «Volver a antes» deshace ese cambio y todos los posteriores.</p>
      <div class="hist">${cambios.map((c, i) => `<div class="hc"><div><b>${esc(c.descripcion)}</b><small class="muted">${esc(c.quien)} · ${esc(fechaHora(c.cuando))}</small></div><button type="button" class="btn sm sec" data-a="deshacer" data-h="${c.id}" data-i="${i}">Volver a antes</button></div>`).join('') || '<p class="muted">Todavía no hay cambios.</p>'}</div>
      <div class="m-b"><button type="button" class="btn" data-a="cerrar">Cerrar</button></div>`);
  }

  async function deshacer(historialId, posteriores) {
    if (!confirm(posteriores ? `Esto deshace este cambio y los ${posteriores} posteriores. ¿Seguimos?` : '¿Deshacer este cambio?')) return;
    if (S.cola.length) { toast('Esperá a que termine de guardar'); return; }
    const r = await api('deshacer', { method: 'POST', body: { historialId, quien: S.quien } });
    if (r.status === 200) {
      S.base = r.data.doc; S.version = r.data.version; S.actualizado = r.data.actualizado;
      recomponer(); render(); cerrarModal(); toast('Listo, quedó como estaba');
    } else toast('No se pudo deshacer. Probá de nuevo.');
  }

  // ── Exportar ────────────────────────────────────────────────────────────
  function descargar(blob, nombre) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const archivoBase = () => `${S.id}-${hoy()}`;

  function filasExport() {
    const A = L.analizar(S.doc, hoy());
    const provs = L.PROVEEDORES.map(p => p.id);
    const titulos = [['N.º', 'Título', 'ISBN', 'Necesarios', ...provs.map(L.provNombre), 'Tenemos', 'En la mano', 'En Uruguay', 'De más', 'Faltan', 'Acción recomendada', 'Responsable', 'Gaby', 'Lola', 'Seba', 'Venta UYU']];
    for (const { t, a } of A.titulos) {
      titulos.push([t.n || '', t.titulo, t.isbn, a.nec, ...provs.map(p => a.porProv[p] || 0), a.total, a.firmes, a.enUy, a.exceso, a.faltan, a.accion, nombreU(t.responsable),
        ...L.USUARIOS.map(u => (a.validos[u.id] ? `Sí ${fechaHora(t.checks[u.id].cuando)}` : 'No')), Number(t.ventaUYU) || 0]);
    }
    const ejemplares = [['Título', 'ISBN', 'Proveedor', 'Pedido', 'Estado', 'Fecha de servicio', 'Conflicto', 'Último cambio', 'Por']];
    for (const e of S.doc.ejemplares) {
      const t = S.doc.titulos.find(x => x.id === e.tituloId) || {};
      const ped = S.doc.pedidos.find(p => p.id === e.pedidoId);
      const u = (e.hist || [])[e.hist.length - 1] || {};
      ejemplares.push([t.titulo || '', t.isbn || '', L.provNombre(e.prov), ped ? ped.codigo : '', L.ESTADO_TXT[e.estado], fecha(e.fechaServicio), e.conflicto || '', fechaHora(u.cuando), u.quien || '']);
    }
    const pedidos = [['Proveedor', 'Pedido', 'Fecha', 'Estado', 'Importe €', 'Detalle', 'Nota']];
    for (const p of S.doc.pedidos) pedidos.push([L.provNombre(p.prov), p.codigo, fecha(p.fecha), p.estado, p.importeEUR == null ? '' : Number(p.importeEUR), p.detalle || '', p.nota || '']);
    const alertas = [['Nivel', 'Alerta']].concat(A.alertas.map(x => [NIVEL_TXT[x.nivel], x.texto]));
    return { A, hojas: [['Títulos', titulos], ['Ejemplares', ejemplares], ['Pedidos', pedidos], ['Alertas', alertas]] };
  }

  function crc32(buf) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) {
      let c = (crc ^ buf[i]) & 0xFF;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
      crc = (crc >>> 8) ^ c;
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(archivos) {
    const enc = new TextEncoder(); const partes = []; const central = []; let off = 0;
    for (const f of archivos) {
      const nombre = enc.encode(f.nombre); const datos = enc.encode(f.texto); const crc = crc32(datos);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x21, true);
      h.setUint32(14, crc, true); h.setUint32(18, datos.length, true); h.setUint32(22, datos.length, true); h.setUint16(26, nombre.length, true);
      partes.push(new Uint8Array(h.buffer), nombre, datos);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 0x21, true);
      c.setUint32(16, crc, true); c.setUint32(20, datos.length, true); c.setUint32(24, datos.length, true); c.setUint16(28, nombre.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nombre);
      off += 30 + nombre.length + datos.length;
    }
    const tam = central.reduce((s, x) => s + x.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, archivos.length, true); e.setUint16(10, archivos.length, true); e.setUint32(12, tam, true); e.setUint32(16, off, true);
    return new Blob([...partes, ...central, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xlsx(hojas) {
    const x = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    const col = n => { let s = ''; n += 1; while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
    const hoja = filas => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${filas.map((f, i) => `<row r="${i + 1}">${f.map((v, j) => {
      const ref = `${col(j)}${i + 1}`; const s = i === 0 ? ' s="1"' : '';
      return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"${s}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    }).join('')}</row>`).join('')}</sheetData></worksheet>`;
    const ns = 'http://schemas.openxmlformats.org';
    const archivos = [
      { nombre: '[Content_Types].xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { nombre: '_rels/.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { nombre: 'xl/workbook.xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${hojas.map(([n], i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { nombre: 'xl/_rels/workbook.xml.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nombre: 'xl/styles.xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
      ...hojas.map(([, filas], i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, texto: hoja(filas) })),
    ];
    return zip(archivos);
  }

  function imprimir() {
    const { A, hojas } = filasExport();
    const m = S.doc.meta;
    const tabla = filas => `<table><thead><tr>${filas[0].map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${filas.slice(1).map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const titulos = [['N.º', 'Título', 'ISBN', 'Nec.', 'Proveedores', 'En Uruguay', 'Acción', 'Verificado']].concat(A.titulos.map(({ t, a }) => [t.n || '', t.titulo, t.isbn, a.nec, Object.entries(a.porProv).map(([p, n]) => `${L.provNombre(p)} ${n}`).join(', '), a.enUy, a.accion, L.USUARIOS.filter(u => a.validos[u.id]).map(u => u.nombre).join(', ') || '—']));
    document.getElementById('imprimir').innerHTML = `<h1>${esc(m.nombre)}</h1><p>${esc(m.organismo)} · ${esc(m.ordenCompra)} · Entrega hasta ${esc(fecha(m.fechaLimite))} · Informe del ${esc(fechaHora(new Date().toISOString()))} por ${esc(nombreU(S.quien) || '—')}</p>
      <p><b>Necesarios ${A.kpi.necesarios}</b> · Cubiertos ${A.kpi.cubiertos} · En Uruguay ${A.kpi.enUy} · Entregados ${A.kpi.entregados} · Posibles duplicados ${A.kpi.duplicados} · Sin cobertura ${A.kpi.sinCobertura} · Días restantes ${A.kpi.dias == null ? '—' : A.kpi.dias}</p>
      <h2>Títulos</h2>${tabla(titulos)}<h2>Alertas</h2>${tabla(hojas[3][1])}<h2>Ejemplares</h2>${tabla(hojas[1][1])}<h2>Pedidos</h2>${tabla(hojas[2][1])}`;
    window.print();
  }

  // ── Adjuntos ────────────────────────────────────────────────────────────
  async function achicarImagen(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return file;
    try {
      const img = await createImageBitmap(file);
      const max = 1800; const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
      return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch { return file; }
  }

  async function adjuntar(input) {
    const file = input.files && input.files[0];
    const tituloId = input.dataset.t;
    if (!file) return;
    if (!S.quien) { pedirQuien(); return; }
    toast('Subiendo comprobante…');
    const listo = await achicarImagen(file);
    if (listo.size > 1.5 * 1024 * 1024) { toast('El archivo supera 1,5 MB. Probá con una foto o un PDF más liviano.'); return; }
    const fd = new FormData();
    fd.append('archivo', listo); fd.append('tituloId', tituloId); fd.append('quien', S.quien);
    const r = await api('adjunto', { method: 'POST', body: fd });
    if (r.status !== 200) { toast(`No se pudo subir: ${(r.data && r.data.error) || r.status}`); return; }
    const adj = r.data.adjunto;
    const t = S.doc.titulos.find(x => x.id === tituloId);
    mutar(`Comprobante en «${t.titulo}»: ${adj.nombre}`, d => {
      const tt = d.titulos.find(x => x.id === tituloId);
      if (tt) { tt.adjuntos = tt.adjuntos || []; tt.adjuntos.push({ ...adj, quien: nombreU(S.quien) }); }
    });
    S.abiertos.add(`com-${tituloId}`);
    toast('Comprobante guardado');
  }

  // ── Eventos ─────────────────────────────────────────────────────────────
  const titulo = id => S.doc.titulos.find(t => t.id === id);

  document.addEventListener('click', async ev => {
    const el = ev.target.closest('[data-a]');
    if (!el || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type !== 'button')) return;
    const a = el.dataset.a;
    const quien = nombreU(S.quien);
    if (a === 'cerrar') { cerrarModal(); return; }
    if (a === 'recargar') { location.reload(); return; }
    if (a === 'quien') { pedirQuien(); return; }
    if (a === 'soy') { S.quien = el.dataset.u; localStorage.setItem('utu_quien', S.quien); cerrarModal(); render(); toast(`Hola, ${nombreU(S.quien)}`); return; }
    if (a === 'isbn') {
      const v = el.dataset.v;
      try { await navigator.clipboard.writeText(v); } catch {
        const ta = document.createElement('textarea'); ta.value = v; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      }
      toast(`ISBN ${v} copiado`); return;
    }
    if (a === 'ir') {
      const id = el.dataset.t;
      S.abiertos.add(`f-${id}`); S.abiertos.add('cubiertos'); render();
      const destino = document.getElementById(`t-${id}`);
      if (destino) destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (a === 'cant') {
      const { t, p } = el.dataset; const n = Number(el.dataset.n);
      const ids = [1, 2, 3, 4].map(() => L.nuevoId('e'));
      mutar(`«${titulo(t).titulo}»: ${L.provNombre(p)} → ${n}`, (d, cuando) => L.fijarCantidad(d, t, p, n, quien, cuando, ids));
      return;
    }
    if (a === 'check') {
      const { t, u } = el.dataset;
      if (u !== S.quien) return;
      const tt = titulo(t);
      const firma = L.firmaTitulo(S.doc, tt);
      const ya = tt.checks && tt.checks[u] && tt.checks[u].firma === firma;
      mutar(`${quien} ${ya ? 'quitó su verificación de' : 'verificó'} «${tt.titulo}»`, (d, cuando) => {
        const x = d.titulos.find(y => y.id === t); if (!x) return;
        x.checks = x.checks || {};
        x.checks[u] = ya ? null : { cuando, firma };
      });
      return;
    }
    if (a === 'reg') { abrirRegistro(el.dataset.t, el.dataset.k); return; }
    if (a === 'aclarado') {
      const id = el.dataset.e;
      mutar('Conflicto marcado como aclarado', (d, cuando) => { const e = d.ejemplares.find(x => x.id === id); if (e) { e.hist.push({ estado: e.estado, quien, cuando, nota: `Aclarado: ${e.conflicto}` }); e.conflicto = ''; } });
      return;
    }
    if (a === 'comentar') {
      const t = el.dataset.t; const k = `c-${t}`;
      const texto = String(S.borradores[k] || '').trim();
      if (!texto) { toast('Escribí algo primero'); return; }
      const id = L.nuevoId('m');
      delete S.borradores[k];
      mutar(`Comentario en «${titulo(t).titulo}»`, (d, cuando) => { const x = d.titulos.find(y => y.id === t); if (x) { x.comentarios = x.comentarios || []; x.comentarios.push({ id, quien, cuando, texto }); } });
      return;
    }
    if (a === 'tarea') {
      const id = el.dataset.k;
      const tk = S.doc.tareas.find(x => x.id === id);
      mutar(`${tk.hecha ? 'Reabrió' : 'Completó'}: ${tk.texto}`, (d, cuando) => { const x = d.tareas.find(y => y.id === id); if (x) x.hecha = x.hecha ? null : { quien, cuando }; });
      return;
    }
    if (a === 'quitar-titulo') {
      const t = el.dataset.t;
      if (!confirm(`¿Quitar «${titulo(t).titulo}» y sus ejemplares? Se puede deshacer desde el historial.`)) return;
      mutar(`Quitó el título «${titulo(t).titulo}»`, d => { d.titulos = d.titulos.filter(x => x.id !== t); d.ejemplares = d.ejemplares.filter(e => e.tituloId !== t); });
      return;
    }
    if (a === 'historial') { abrirHistorial(); return; }
    if (a === 'deshacer') { deshacer(Number(el.dataset.h), Number(el.dataset.i)); return; }
    if (a === 'exp-json') {
      descargar(new Blob([JSON.stringify({ id: S.id, version: S.version, exportado: new Date().toISOString(), doc: S.doc }, null, 2)], { type: 'application/json' }), `${archivoBase()}.json`);
      return;
    }
    if (a === 'exp-xlsx') { descargar(xlsx(filasExport().hojas), `${archivoBase()}.xlsx`); return; }
    if (a === 'exp-pdf') { imprimir(); }
  });

  document.addEventListener('change', async ev => {
    const el = ev.target;
    const a = el.dataset && el.dataset.a;
    if (!a) return;
    const quien = nombreU(S.quien);
    if (a === 'estado') {
      const id = el.dataset.e; const estado = el.value;
      const e = S.doc.ejemplares.find(x => x.id === id);
      const t = titulo(e.tituloId);
      if (estado === 'cancelado' || estado === 'cancel_sol') {
        const prueba = clon(S.doc); prueba.ejemplares.find(x => x.id === id).estado = estado;
        const r = L.analizarTitulo(prueba, prueba.titulos.find(x => x.id === t.id));
        if (r.faltan > 0 && !confirm(`Así «${t.titulo}» queda sin cobertura. ¿Seguro?`)) { render(); return; }
      }
      mutar(`«${t.titulo}»: ${L.provNombre(e.prov)} → ${L.ESTADO_TXT[estado]}`, (d, cuando) => { const x = d.ejemplares.find(y => y.id === id); if (x) L.marcaEstado(x, estado, quien, cuando, ''); });
      return;
    }
    if (a === 'fecha') {
      const id = el.dataset.e; const v = el.value;
      const e = S.doc.ejemplares.find(x => x.id === id);
      mutar(`${L.provNombre(e.prov)} · «${titulo(e.tituloId).titulo}»: fecha ${fecha(v) || 'borrada'}`, d => {
        // Una fecha de servicio vale para todo el pedido: se copia a sus reservas.
        for (const x of d.ejemplares) if (x.id === id || (e.pedidoId && x.pedidoId === e.pedidoId && x.estado === 'reservado' && !x.fechaServicio)) x.fechaServicio = v;
      });
      return;
    }
    if (a === 'resp') {
      const t = el.dataset.t; const v = el.value;
      mutar(`«${titulo(t).titulo}»: responsable ${nombreU(v) || 'nadie'}`, d => { const x = d.titulos.find(y => y.id === t); if (x) x.responsable = v; });
      return;
    }
    if (a === 'tarea-resp') {
      const id = el.dataset.k; const v = el.value;
      mutar(`Tarea asignada a ${nombreU(v) || 'nadie'}`, d => { const x = d.tareas.find(y => y.id === id); if (x) x.responsable = v; });
      return;
    }
    if (a === 'otro-prov') {
      const t = el.dataset.t; const p = el.value;
      if (p) { S.provExtra[t] = [...(S.provExtra[t] || []), p]; render(); }
      return;
    }
    if (a === 'ped') {
      const { p, f } = el.dataset; const v = el.value.slice(0, 300);
      mutar(`Pedido ${S.doc.pedidos.find(x => x.id === p).codigo}: ${f} actualizado`, d => { const x = d.pedidos.find(y => y.id === p); if (x) x[f] = v; });
      return;
    }
    if (a === 'tc') {
      const v = el.value === '' ? null : Number(el.value);
      mutar(`Tipo de cambio ${v || 'borrado'}`, d => { d.economia = d.economia || {}; d.economia.tipoCambio = v; });
      return;
    }
    if (a === 'meta') {
      const f = el.dataset.f; let v = el.value;
      if (f === 'importeUYU') v = v === '' ? null : Number(v);
      mutar(`Datos de la orden: ${f}`, d => { d.meta[f] = v; });
      return;
    }
    if (a === 'adjuntar') { await adjuntar(el); el.value = ''; return; }
    if (a === 'restaurar') {
      const file = el.files && el.files[0]; el.value = '';
      if (!file) return;
      let datos;
      try { datos = JSON.parse(await file.text()); } catch { toast('El archivo no es una copia válida'); return; }
      const doc = datos && datos.doc ? datos.doc : datos;
      const error = L.validarDoc(doc);
      if (error) { toast(`La copia no sirve (${error})`); return; }
      if (!confirm(`¿Reemplazar todo por la copia «${file.name}»? Lo actual queda en el historial.`)) return;
      mutar(`Restauró la copia ${file.name}`, d => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, clon(doc)); });
    }
  });

  document.addEventListener('input', ev => {
    const k = ev.target.dataset && ev.target.dataset.draft;
    if (k) S.borradores[k] = ev.target.value;
  });
  document.addEventListener('focusout', () => setTimeout(() => { if (S.renderPendiente) renderSiSePuede(); }, 50));
  document.addEventListener('toggle', ev => {
    const k = ev.target.dataset && ev.target.dataset.k;
    if (!k || ev.target.tagName !== 'DETAILS') return;
    if (ev.target.open) S.abiertos.add(k); else S.abiertos.delete(k);
    sessionStorage.setItem('utu_abiertos', JSON.stringify([...S.abiertos]));
  }, true);
  document.addEventListener('submit', async ev => {
    const form = ev.target;
    const tipo = form.dataset.form;
    if (!tipo) return;
    ev.preventDefault();
    if (tipo === 'reg') { guardarRegistro(form); return; }
    const fd = new FormData(form);
    if (tipo === 'titulo') {
      const nuevo = { id: L.nuevoId('t'), n: S.doc.titulos.length + 1, titulo: String(fd.get('titulo')).trim(), isbn: String(fd.get('isbn')).replace(/[^\dXx]/g, ''), necesarios: Number(fd.get('necesarios')) || 1, ventaUYU: fd.get('venta') === '' ? null : Number(fd.get('venta')), responsable: '', nota: '', alternativa: '', checks: {}, comentarios: [], adjuntos: [] };
      mutar(`Agregó el título «${nuevo.titulo}»`, d => { d.titulos.push(clon(nuevo)); });
      form.reset();
      return;
    }
    if (tipo === 'nueva') {
      if (!S.quien) { pedirQuien(); return; }
      const body = { quien: S.quien, nombre: fd.get('nombre'), ordenCompra: fd.get('ordenCompra'), organismo: fd.get('organismo'), fechaLimite: fd.get('fechaLimite'), nuevoId: String(fd.get('ordenCompra') || fd.get('nombre')).toLowerCase() };
      const r = await api('nueva', { method: 'POST', body });
      if (r.status === 200) location.href = `/panel/utu?adj=${encodeURIComponent(r.data.id)}`;
      else toast(r.data && r.data.error === 'ya_existe' ? 'Ya existe una adjudicación con esa orden de compra' : 'No se pudo crear');
    }
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && $modal.classList.contains('ver') && S.quien) cerrarModal(); });

  cargar().then(() => { if (!S.quien) pedirQuien(); });
  api('lista').then(r => { S.adjudicaciones = (r.data && r.data.adjudicaciones) || []; if (S.doc && S.abiertos.has('orden')) renderSiSePuede(); }).catch(() => {});
  setInterval(sondear, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sondear(); });
}

const ESTILOS = `
:root{--bg:#f6f7f9;--card:#fff;--tx:#0f172a;--mu:#64748b;--ln:#e5e7eb;--ac:#111827;
--rojo:#dc2626;--rojo-bg:#fef2f2;--amarillo:#d97706;--amarillo-bg:#fffbeb;--verde:#16a34a;--verde-bg:#f0fdf4;--azul:#2563eb;--azul-bg:#eff6ff;--gris:#94a3b8;--gris-bg:#f1f5f9;
--r:16px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--tx);font-size:17px;line-height:1.5;overflow-x:hidden}
#app{max-width:1120px;margin:0 auto;padding:0 20px 80px}
a{color:var(--azul)}.muted{color:var(--mu);font-weight:400}small{display:block;font-size:13px}
h1,h2,h3{letter-spacing:-.02em;margin:0}h2{font-size:22px;display:flex;gap:10px;align-items:baseline}h3{font-size:19px}
button,select,input,textarea{font:inherit;color:inherit}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 18px;border-radius:12px;border:1px solid var(--ac);background:var(--ac);color:#fff;font-weight:600;cursor:pointer;font-size:15px;white-space:nowrap}
.btn.sec{background:#fff;color:var(--tx);border-color:var(--ln)}.btn.sec:hover{border-color:#cbd5e1}.btn.sm{min-height:34px;padding:0 12px;font-size:14px}
.btn.peligro{color:var(--rojo)}
input,select,textarea{border:1px solid var(--ln);border-radius:10px;padding:10px 12px;background:#fff;min-height:44px;max-width:100%}
textarea{width:100%;resize:vertical}label{font-size:14px;color:var(--mu);display:flex;flex-direction:column;gap:4px}
.top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;padding:14px 0;background:rgba(246,247,249,.92);backdrop-filter:blur(10px)}
.top .volver{font-size:14px;color:var(--mu);text-decoration:none}.top-t{flex:1;min-width:0;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}.top-t b{font-size:16px}
.red{font-size:13px;color:var(--mu);display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.red i{width:8px;height:8px;border-radius:50%;background:var(--gris)}
.red.verde i{background:var(--verde)}.red.amarillo i{background:var(--amarillo)}.red.rojo i{background:var(--rojo)}.red.rojo{color:var(--rojo)}
.yo{border:1px solid var(--ln);background:#fff;border-radius:999px;padding:8px 16px;font-weight:600;cursor:pointer;min-height:40px}
.hero{background:var(--card);border:1px solid var(--ln);border-radius:24px;padding:28px;margin:6px 0 16px;border-top:6px solid var(--amarillo)}
.hero.n-rojo{border-top-color:var(--rojo)}.hero.n-verde{border-top-color:var(--verde)}
.hero h1{font-size:clamp(26px,4vw,38px);line-height:1.15;margin:6px 0 20px}.kicker{margin:0;color:var(--mu);font-size:14px}
.barras{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px 28px}
.bl{display:flex;justify-content:space-between;font-size:14px;color:var(--mu)}.bl b{color:var(--tx)}
.bt{height:8px;background:var(--gris-bg);border-radius:9px;overflow:hidden;margin-top:6px}.bt i{display:block;height:100%;border-radius:9px}
.b-azul{background:var(--azul)}.b-verde{background:var(--verde)}.b-gris{background:#64748b}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:12px;margin-bottom:16px}
.kpi{background:var(--card);border:1px solid var(--ln);border-radius:var(--r);padding:16px 18px}.kpi small{color:var(--mu)}
.kpi b{display:block;font-size:36px;line-height:1.1;letter-spacing:-.03em;margin-top:4px}.kpi span{font-size:13px;color:var(--mu)}
.k-rojo b{color:var(--rojo)}.k-verde b{color:var(--verde)}.k-amarillo b{color:var(--amarillo)}
.respuestas{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:28px}
.rp{background:var(--card);border:1px solid var(--ln);border-radius:var(--r);padding:14px 18px}.rp small{color:var(--mu)}.rp p{margin:4px 0 0;font-size:15px;font-weight:500}
.bloque{margin:0 0 28px}.bloque>h2{margin-bottom:12px}
.tcard{background:var(--card);border:1px solid var(--ln);border-radius:20px;padding:22px;margin-bottom:14px;border-left:6px solid var(--amarillo)}
.tcard.n-rojo{border-left-color:var(--rojo)}.tcard.n-verde{border-left-color:var(--verde)}.tcard.n-gris{border-left-color:var(--gris)}
.th h3{font-size:22px;margin:8px 0 6px;overflow-wrap:anywhere}.num{color:var(--mu);margin-right:8px;font-weight:500}
.badge{display:inline-block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;padding:3px 10px;border-radius:999px}
.badge.n-rojo{background:var(--rojo-bg);color:var(--rojo)}.badge.n-amarillo{background:var(--amarillo-bg);color:var(--amarillo)}.badge.n-verde{background:var(--verde-bg);color:var(--verde)}.badge.n-gris{background:var(--gris-bg);color:var(--mu)}
.isbn{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.isbn code{font-size:16px;background:var(--gris-bg);padding:4px 10px;border-radius:8px}
.cuenta{display:flex;flex-wrap:wrap;gap:12px 28px;margin:18px 0;align-items:flex-end}.cuenta small{color:var(--mu)}.cuenta b{font-size:28px;line-height:1}
.resp{margin-left:auto}.resp select{min-width:130px}
.accion{border-radius:14px;padding:14px 16px;background:var(--amarillo-bg)}.accion small{color:var(--amarillo);font-weight:700;text-transform:uppercase;letter-spacing:.05em;font-size:12px}
.accion p{margin:2px 0 0;font-size:18px;font-weight:600}.accion.n-rojo{background:var(--rojo-bg)}.accion.n-rojo small{color:var(--rojo)}.accion.n-verde{background:var(--verde-bg)}.accion.n-verde small{color:var(--verde)}
.nota{color:#334155;font-size:15px;margin:12px 0 0}.nota.alt{color:var(--azul)}
.provs{display:grid;gap:8px;margin-top:16px}
.prov{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--ln);border-radius:14px;flex-wrap:wrap}.prov.cero{opacity:.65}
.pn b{font-size:16px}.pn small{color:var(--mu)}.t-azul{color:var(--azul)!important;font-weight:600}.t-rojo{color:var(--rojo)}
.seg{display:inline-flex;background:var(--gris-bg);border-radius:12px;padding:3px;gap:3px}
.seg button{min-width:52px;min-height:44px;border:0;border-radius:10px;background:transparent;font-weight:700;font-size:18px;cursor:pointer;color:var(--mu)}
.seg button.on{background:#fff;color:var(--tx);box-shadow:0 1px 3px rgba(15,23,42,.15)}
.mas-prov{flex-direction:row;align-items:center;gap:10px;margin-top:8px}.mas-prov select{min-height:38px}
.regs,.verif{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:16px}.lbl{font-size:13px;color:var(--mu);width:100%;font-weight:600}
.chk{display:flex;align-items:center;gap:10px;min-height:56px;padding:8px 16px 8px 10px;border:1.5px solid var(--ln);border-radius:14px;background:#fff;cursor:pointer;text-align:left;flex:1 1 150px}
.chk .box{width:28px;height:28px;border-radius:8px;border:2px solid #cbd5e1;display:grid;place-items:center;font-weight:800;color:#fff;flex:none}
.chk.on{border-color:var(--verde);background:var(--verde-bg)}.chk.on .box{background:var(--verde);border-color:var(--verde)}
.chk.vieja{border-color:var(--amarillo);background:var(--amarillo-bg)}.chk small{color:var(--mu)}.chk:disabled{cursor:default}.chk:disabled:not(.on){opacity:.75}
.det{margin-top:12px;border-top:1px solid var(--ln)}.det>summary{cursor:pointer;padding:12px 0;font-weight:600;list-style:none;display:flex;gap:10px;align-items:center}
.det>summary::-webkit-details-marker{display:none}.det>summary::before{content:"›";display:inline-block;transition:transform .15s;color:var(--mu);font-size:20px;width:12px}
.det[open]>summary::before{transform:rotate(90deg)}.det.grande{background:var(--card);border:1px solid var(--ln);border-radius:20px;padding:4px 20px;margin-top:12px}
.det.grande>.det-c{padding-bottom:16px}
.det.fila{border:1px solid var(--ln);border-radius:14px;padding:0 14px;margin-top:8px;background:#fff}
.det.fila>summary{align-items:flex-start}.ft{flex:1;min-width:0}.ft b{display:block;overflow-wrap:anywhere}.chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px;margin-top:4px}
.chip{background:var(--gris-bg);border-radius:999px;padding:2px 10px;font-size:13px;text-decoration:none;color:var(--tx)}.chip.on{background:var(--ac);color:#fff}
.minis{display:flex;gap:4px}.mini{width:24px;height:24px;border-radius:7px;background:var(--gris-bg);color:var(--mu);font-size:12px;font-weight:700;display:grid;place-items:center}.mini.on{background:var(--verde);color:#fff}
.det.fila .tcard{border:0;border-left:0;padding:0 0 12px;margin:0}
.dot{width:10px;height:10px;border-radius:50%;background:var(--amarillo);flex:none;margin-top:7px;display:inline-block}
.dot.n-rojo,.c-rojo>.ej-a .dot{background:var(--rojo)}.dot.n-verde,.c-verde>.ej-a .dot{background:var(--verde)}.dot.n-gris,.c-gris>.ej-a .dot{background:var(--gris)}.c-azul>.ej-a .dot{background:var(--azul)}
.ej{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;padding:12px;border-radius:12px;margin-bottom:8px;background:var(--amarillo-bg)}
.ej.c-rojo{background:var(--rojo-bg)}.ej.c-verde{background:var(--verde-bg)}.ej.c-azul{background:var(--azul-bg)}.ej.c-gris{background:var(--gris-bg);color:var(--mu)}
.ej-a{display:flex;gap:10px;min-width:0;flex:1 1 260px}.ej-b{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end}.fs{font-size:12px}
.conf{width:100%;border-top:1px dashed #fca5a5;padding-top:8px}.conf p{margin:0 0 8px;color:var(--rojo);font-weight:500}
.com{padding:8px 0;border-bottom:1px solid var(--ln)}.com p{margin:2px 0 0}
.escribir{display:flex;gap:8px;margin-top:10px;align-items:flex-start}.adjs{display:flex;flex-direction:column;gap:6px;margin-top:12px;align-items:flex-start}
.adj{font-size:15px}
.alertas{list-style:none;margin:0;padding:0;background:var(--card);border:1px solid var(--ln);border-radius:20px;overflow:hidden}
.alertas li{display:flex;gap:12px;padding:12px 18px;border-bottom:1px solid var(--ln);font-size:15px}.alertas li:last-child{border-bottom:0}.alertas li[data-a]{cursor:pointer}.alertas li[data-a]:hover{background:var(--bg)}
.tareas{background:var(--card);border:1px solid var(--ln);border-radius:20px;overflow:hidden}
.tarea{display:flex;gap:14px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--ln)}.tarea:last-child{border-bottom:0}
.tbox{width:32px;height:32px;border-radius:9px;border:2px solid #cbd5e1;background:#fff;cursor:pointer;font-weight:800;color:#fff;flex:none}
.tarea.hecha .tbox{background:var(--verde);border-color:var(--verde)}.tarea.hecha .tt>span{text-decoration:line-through;color:var(--mu)}.tt{flex:1;min-width:0}
.tarea select{min-height:38px;padding:6px 10px}
.ok-msg{background:var(--verde-bg);color:var(--verde);border-radius:14px;padding:14px 18px;font-weight:600}
.pedido{border:1px solid var(--ln);border-radius:14px;padding:14px;margin-top:10px}.pedido p{margin:6px 0;font-size:15px}
.ph{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline}.imp{margin-left:auto}
.pf{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-top:8px}
.crono{margin:8px 0;padding-left:20px;font-size:15px}.links{font-size:14px}
.tabla{width:100%;border-collapse:collapse;font-size:15px}.tabla td{padding:10px 0;border-bottom:1px solid var(--ln);vertical-align:top}.tabla .r{text-align:right;padding-left:12px}
.tc{margin-top:14px;max-width:280px}
.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:10px}.ancho{margin-bottom:18px}
.form-linea{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 18px}.form-linea input{flex:1 1 160px}
.det-c h3{margin-top:12px}
.pie{border-top:1px solid var(--ln);padding-top:18px}.pie-b{display:flex;flex-wrap:wrap;gap:8px}.pie p{font-size:14px}
#modal{display:none}#modal.ver{display:block}
.m-fondo{position:fixed;inset:0;background:rgba(15,23,42,.4);z-index:20}
.m-caja{position:fixed;z-index:21;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow:auto;background:#fff;border-radius:22px;padding:24px;box-shadow:0 20px 60px rgba(15,23,42,.25)}
.m-caja h2{margin-bottom:4px}.m-caja form>label,.m-caja .fila2{margin-top:12px}.fila2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.radios,.ejs{display:grid;gap:8px;margin-top:12px}.radio{flex-direction:row;align-items:center;gap:12px;border:1px solid var(--ln);border-radius:12px;padding:12px 14px;color:var(--tx);font-size:16px;cursor:pointer}
.radio input{width:22px;height:22px;min-height:0;margin:0;flex:none}
.m-b{display:flex;justify-content:flex-end;gap:8px;margin-top:20px}
.quienes{display:grid;gap:10px;margin-top:16px}.q{display:block;text-align:left;border:1.5px solid var(--ln);border-radius:16px;padding:16px 18px;background:#fff;cursor:pointer}
.q b{font-size:20px}.q small{color:var(--mu)}.q.on,.q:hover{border-color:var(--ac)}
.hist{display:grid;gap:2px;margin-top:12px}.hc{display:flex;gap:12px;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--ln)}.hc b{font-weight:500;font-size:15px}
#toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,20px);background:var(--ac);color:#fff;padding:12px 20px;border-radius:12px;opacity:0;transition:.2s;pointer-events:none;z-index:30;max-width:calc(100vw - 32px)}
#toast.ver{opacity:1;transform:translate(-50%,0)}
.vacio{padding:20vh 0;text-align:center}
#imprimir{display:none}
@media (max-width:640px){#app{padding:0 12px 60px}.hero{padding:20px}.tcard{padding:16px}.top-t span{display:none}.resp{margin-left:0;width:100%}.escribir{flex-direction:column}.escribir .btn{width:100%}
.kpi b{font-size:30px}.seg button{min-width:48px}.cuenta{gap:12px 20px}.fila2{grid-template-columns:1fr}}
@media print{body{background:#fff;font-size:11px}#app,#modal,#toast{display:none!important}#imprimir{display:block}
#imprimir table{width:100%;border-collapse:collapse;margin-bottom:14px}#imprimir th,#imprimir td{border:1px solid #ccc;padding:4px;text-align:left;vertical-align:top}#imprimir h1{font-size:20px}#imprimir h2{font-size:15px;margin-top:14px}}
`;

export const UTU_APP_VERSION = '3';

/** El JavaScript de la página, servido como archivo aparte: Cloudflare no lo toca. */
export function scriptUtu() {
  // Cloudflare empaqueta con esbuild (keepNames) y mete llamadas a __name dentro de las
  // funciones; en el navegador no existe, así que se define antes de correr la app.
  return new Response(`"use strict";var __name=function(f){return f};(${appCliente.toString()})((${crearLogica.toString()})());`, { headers: {
    'Content-Type': 'application/javascript;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow',
  } });
}

export function paginaUtu() {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>UTU 313 · Control de compra</title><style>${ESTILOS}</style></head>
<body><main id="app"><div class="vacio"><p class="muted">Cargando…</p><noscript><p>Hace falta activar JavaScript para usar esta página.</p></noscript></div></main><div id="modal"></div><div id="toast" role="status" aria-live="polite"></div><div id="imprimir"></div>
<script src="/panel/utu/app.js?v=${UTU_APP_VERSION}" defer data-cfasync="false"></script></body></html>`;
  return new Response(html, { headers: {
    'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  } });
}

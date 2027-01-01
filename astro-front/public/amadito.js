// Tulio, el asistente virtual de la librería. Lo carga wa-ref.js en todas las páginas menos panel, carrito, pedido y cuenta.
// El gato se llama Tulio (Seba, 28/12/2026); "amadito" quedó como nombre interno de archivos, cookie y tabla.
(function () {
  'use strict';
  if (window.__amadito) return;
  window.__amadito = true;
  var IDEAS = ['Busco un libro agotado', '¿Cuánto demora un encargo?', '¿Por qué hay libros más caros?', '¿Cómo pago en 12 cuotas?', 'Ayudame a elegir un regalo', '¿Cuándo me lo pueden llevar?'];
  var ATAJOS = [['¿Cuánto demora?', '¿Cuánto demora en llegar?'], ['¿Por qué ese precio?', '¿Por qué cuesta ese precio?'], ['12 cuotas', '¿Cómo pago en 12 cuotas?'], ['Entrega', '¿Cuándo y cómo me lo entregan?'], ['Hablar con una persona', 'Quiero hablar con una persona de la librería']];
  var GLOBOS = ['¿Buscás un libro difícil?', '¿Cuánto demora un encargo?', '¿Un regalo? Te ayudo a elegir', '¿Por qué hay libros más caros?'];
  var GUARDADO = 'amadito_charla', charla = [], ocupado = false, espera = null, correo = null;
  try { charla = JSON.parse(sessionStorage.getItem(GUARDADO) || '[]'); if (!Array.isArray(charla)) charla = []; } catch (e) { charla = []; }
  var host = document.createElement('div');
  host.id = 'amadito';
  document.body.appendChild(host);
  var raiz = host.attachShadow({ mode: 'open' });
  raiz.innerHTML = '<style>' +
    '*{box-sizing:border-box}[hidden]{display:none!important}' +
    '.gato,.caja{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#18120e}' +
    '.gato{position:fixed;right:1rem;bottom:calc(1rem + 68px + var(--sube,0px) + env(safe-area-inset-bottom,0px));z-index:55;display:flex;align-items:flex-end;gap:.5rem}' +
    '.cara{position:relative;flex:none;width:76px;height:92px;padding:0;border:0;background:none;cursor:pointer;filter:drop-shadow(0 4px 8px rgba(24,18,14,.28))}.cara svg{display:block;margin:0 auto;overflow:visible;transform-origin:50% 100%;animation:saluda 7s ease-in-out 2s infinite}' +
    '.cara span{position:absolute;left:0;right:0;bottom:0;padding:.12rem 0;border-radius:999px;background:#b4442b;color:#fff;font:700 .82rem/1.35 Inter,system-ui,sans-serif;text-align:center}' +
    '@keyframes saluda{0%,86%,100%{transform:none}89%{transform:translateY(-7px) rotate(-5deg)}92%{transform:none}95%{transform:translateY(-4px) rotate(5deg)}}@keyframes asoma{from{opacity:0;transform:translateY(8px)}}' +
    '.globo{position:relative;max-width:min(230px,calc(100vw - 8rem));margin-bottom:34px;border:2px solid #b4442b;border-radius:1rem 1rem .2rem 1rem;background:#fff;box-shadow:0 6px 18px rgba(24,18,14,.2);animation:asoma .3s ease-out}' +
    '.globo .ir{display:block;padding:.6rem 2.2rem .6rem .8rem;border:0;background:none;color:#18120e;font:800 1rem/1.3 Inter,system-ui,sans-serif;text-align:left;cursor:pointer}.globo .ir small{display:block;margin-top:.15rem;color:#a03a24;font-size:.84rem;font-weight:700}' +
    '.globo .no{position:absolute;top:0;right:0;width:36px;height:36px;border:0;background:none;color:#5d5248;font-size:1.2rem;line-height:1;cursor:pointer}' +
    '@media(prefers-reduced-motion:reduce){.cara svg,.globo{animation:none}}' +
    '.cab img{width:46px;height:46px;border-radius:50%;background:#fff}' +
    'button:focus-visible,a:focus-visible,textarea:focus-visible{outline:3px solid #b4442b;outline-offset:2px}' +
    '.caja{position:fixed;right:1rem;bottom:1rem;z-index:2147483001;width:380px;height:min(620px,calc(100dvh - 2rem));display:flex;flex-direction:column;background:#fffcf6;border:1px solid #d8c9b8;border-radius:1rem;overflow:hidden;box-shadow:0 12px 40px rgba(24,18,14,.28);font-size:1rem;line-height:1.45}' +
    '@media(max-width:560px){.caja{left:0;right:0;bottom:0;width:100%;height:88dvh;border-radius:1rem 1rem 0 0}}' +
    '.cab{display:flex;align-items:center;gap:.6rem;padding:.6rem .7rem;background:#18120e;color:#fff}.cab strong{display:block;font-size:1.05rem}.cab span{font-size:.8rem;color:#e6dccf}' +
    '.x{margin-left:auto;width:44px;height:44px;border:0;border-radius:.6rem;background:transparent;color:#fff;font-size:1.6rem;line-height:1;cursor:pointer}' +
    '.lista:focus{outline:0}.lista{flex:1;overflow-y:auto;padding:.9rem;display:flex;flex-direction:column;gap:.6rem;overscroll-behavior:contain}' +
    '.m{max-width:88%;padding:.6rem .8rem;border-radius:.9rem;white-space:pre-wrap;overflow-wrap:anywhere}.m.a{align-self:flex-start;background:#f1e8dc}.m.p{align-self:flex-end;background:#b4442b;color:#fff}.m.e{color:#5d5248;font-style:italic}' +
    '.libro{display:flex;gap:.7rem;padding:.6rem;border:1px solid #e2d6c6;border-radius:.8rem;background:#fff;color:inherit;text-decoration:none}.libro img{width:62px;height:93px;object-fit:contain;background:#f3efe8;border-radius:.35rem;flex:none}.libro b{display:block;font-size:.95rem;line-height:1.3}.libro small{display:block;color:#5d5248;font-size:.84rem}.libro em{display:block;margin-top:.25rem;font-style:normal;font-weight:800}.libro i{display:block;margin-top:.15rem;font-style:normal;font-size:.84rem;color:#8f4436;font-weight:700}' +
    '.wa{align-self:flex-start;display:inline-flex;align-items:center;min-height:46px;padding:.6rem 1rem;border-radius:.7rem;background:#0c7a43;color:#fff;font-weight:700;text-decoration:none}' +
    '.ideas{display:flex;flex-wrap:wrap;gap:.45rem}.ideas button{min-height:44px;padding:.5rem .8rem;border:1px solid #cdbba6;border-radius:999px;background:#fff;color:#18120e;font:inherit;font-size:.9rem;cursor:pointer;text-align:left}' +
    '.atajos{display:flex;gap:.4rem;padding:.5rem .6rem;overflow-x:auto;border-top:1px solid #e2d6c6;background:#fff;scrollbar-width:none}.atajos button{flex:none;min-height:40px;padding:.35rem .75rem;border:1px solid #cdbba6;border-radius:999px;background:#fffcf6;color:#18120e;font:inherit;font-size:.86rem;white-space:nowrap;cursor:pointer}' +
    'form{display:flex;gap:.5rem;padding:.6rem;border-top:1px solid #e2d6c6;background:#fff}textarea{flex:1;min-width:0;min-height:46px;max-height:110px;padding:.65rem .7rem;border:1px solid #8d7f70;border-radius:.7rem;font:inherit;font-size:16px;resize:none;color:#18120e;background:#fff}form button{min-width:84px;border:0;border-radius:.7rem;background:#b4442b;color:#fff;font:inherit;font-weight:700;cursor:pointer}form button:disabled{opacity:.55}' +
    '.correo{flex-wrap:wrap;padding:.7rem .8rem;border:1px solid #e2d6c6;border-radius:.8rem}.correo label{flex:1 0 100%;font-size:.92rem}.correo label b{display:block}.correo input{flex:1;min-width:0;min-height:46px;padding:.6rem .7rem;border:1px solid #8d7f70;border-radius:.7rem;font:inherit;font-size:16px;color:#18120e;background:#fff}.correo input:focus-visible{outline:3px solid #b4442b;outline-offset:2px}.correo p{flex:1 0 100%;margin:0;font-size:.86rem;color:#a03a24;font-weight:700}' +
    '.espera{align-self:stretch;padding:.7rem .8rem;border-radius:.9rem;background:#f1e8dc}.espera p{margin:0 0 .3rem;color:#5d5248;font-size:.92rem;overflow-wrap:anywhere}.espera p:last-of-type{color:#18120e;font-weight:700}.espera p:last-of-type::after{content:"";display:inline-block;width:.55em;height:.55em;margin-left:.45em;border-radius:50%;background:#b4442b;animation:late 1s ease-in-out infinite}@keyframes late{50%{opacity:.2}}@media(prefers-reduced-motion:reduce){.espera p:last-of-type::after{animation:none}}' +
    '.vistos{display:flex;gap:.6rem;margin-top:.5rem}.vistos div{flex:0 1 31%;min-width:0;font-size:.78rem;line-height:1.25}.vistos img{display:block;width:100%;height:96px;margin-bottom:.25rem;object-fit:contain;background:#fff;border-radius:.35rem}.vistos span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}' +
    '.espera,.luego,.correo{flex:none}.luego{align-self:flex-start;min-height:44px;padding:.5rem .9rem;border:1px solid #b4442b;border-radius:.7rem;background:#fff;color:#a03a24;font:inherit;font-size:.92rem;font-weight:700;text-align:left;cursor:pointer}' +
    '.pie{margin:0;padding:0 .7rem .6rem;background:#fff;font-size:.76rem;color:#5d5248}.pie a{color:#8f4436}' +
    '</style>' +
    '<div class="gato"><div class="globo" hidden><button class="ir" type="button"><b></b><small>Preguntale a Tulio</small></button><button class="no" type="button" aria-label="Cerrar el mensaje">×</button></div>' +
    '<button class="cara" type="button" aria-haspopup="dialog" aria-label="Preguntale a Tulio, el asistente de la librería"><svg viewBox="2 0 56 65" width="66" height="76" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-width="4.2"><path d="M28 57C14 62 5 55 8 45c1-3.5 4-4 5-2" stroke="#1b1714"/></g><g transform="translate(37)"><path d="M-9 33C-13 43-13 53-11 61a2.4 2.4 0 0 0 2.4 2H-2.4a2 2 0 0 0 2-2v-3h.8v3a2 2 0 0 0 2 2H8.600a2.4 2.4 0 0 0 2.4-2C13 53 13 43 9 33Z" fill="#1b1714"/><path d="M-15 21-16.5 2.500Q-16.4 1-15 1.800L-5 9.500Q0 8.3 5 9.500L15 1.800Q16.4 1 16.5 2.500L15 21l4 1.5-3.6 1.7 2.6 3-4.3-.2C11 33.5 6 36 0 36S-11 33.5-13.7 27l-4.3.2 2.6-3-3.6-1.700Z" fill="#1b1714"/><path d="M-13.6 13-14 6l5.2 4.200ZM13.6 13 14 6 8.8 10.200Z" fill="#f4a789"/><ellipse cx="-6.3" cy="21.5" rx="4.5" ry="4.3" fill="#fff"/><ellipse cx="6.3" cy="21.5" rx="4.5" ry="4.3" fill="#fff"/><circle cx="-5.3" cy="21.8" r="2.5" fill="#15110f"/><circle cx="5.3" cy="21.8" r="2.5" fill="#15110f"/><circle cx="-4.5" cy="20.9" r=".9" fill="#fff"/><circle cx="6.1" cy="20.9" r=".9" fill="#fff"/><path d="M-1.5 27h3L0 28.800Z" fill="#f4a789"/><path d="M-2.6 30.200Q-1.2 31.4 0 29.8 1.2 31.4 2.6 30.2" fill="none" stroke="#f7e4d6" stroke-width=".9" stroke-linecap="round"/></g><path d="M20 41.5 31 39v14l-11 2.500Z" fill="#f4a789" stroke="#fff6ec" stroke-width="1"/><path d="M23 44.4 28.5 43.200M23 47.4 28.5 46.2" stroke="#b4442a" stroke-width="1" stroke-linecap="round"/><path d="M30 38Q25 42 27 49" fill="none" stroke="#1b1714" stroke-width="4.6" stroke-linecap="round"/></svg><span>Tulio</span></button></div>' +
    '<section class="caja" role="dialog" aria-label="Conversación con Tulio" hidden><header class="cab"><img src="/icon-192.png" alt="" width="46" height="46"><div><strong>Tulio</strong><span>Asistente virtual de Amado Libros</span></div><button class="x" type="button" aria-label="Cerrar">×</button></header>' +
    '<div class="lista" role="log" aria-live="polite" aria-label="Mensajes" tabindex="0"></div>' +
    '<div class="atajos" role="group" aria-label="Preguntas rápidas"></div>' +
    '<form><textarea rows="1" maxlength="600" aria-label="Escribile a Tulio" placeholder="Preguntame lo que quieras"></textarea><button type="submit">Enviar</button></form>' +
    '<p class="pie">Los precios y plazos valen según la ficha. Tu email, en su casillero; otros datos personales, por WhatsApp. <a href="/privacidad/">Privacidad</a></p></section>';
  function $(s) { return raiz.querySelector(s); }
  var gato = $('.gato'), cara = $('.cara'), globo = $('.globo'), atajos = $('.atajos'), caja = $('.caja'), lista = $('.lista'), campo = $('textarea'), formulario = $('form'), enviar = $('form button');

  function el(tag, clase, texto) {
    var n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto) n.textContent = texto;
    return n;
  }
  function propia(u) { return typeof u === 'string' && /^\/(?:libro|book-cover)\//.test(u); }
  function situacion(b) {
    if (b.situacion === 'en stock') return 'En stock en Montevideo';
    if (b.situacion === 'por encargo') return 'Por encargo' + (b.plazo_dias ? ', unos ' + b.plazo_dias + ' días' : '');
    return 'Lo buscamos y te pasamos precio';
  }
  function pintar(m) {
    lista.appendChild(el('div', 'm ' + (m.de === 'amadito' ? 'a' : 'p'), m.texto));
    (m.libros || []).forEach(function (b) {
      if (!propia(b.url) || !propia(b.tapa)) return;
      var a = el('a', 'libro'), img = el('img'), d = el('div');
      a.href = b.url;
      img.src = b.tapa; img.alt = '';
      img.onerror = function () { img.remove(); };
      d.appendChild(el('b', '', b.titulo));
      if (b.autor) d.appendChild(el('small', '', b.autor));
      if (b.precio) d.appendChild(el('em', '', '$' + Number(b.precio).toLocaleString('es-UY')));
      d.appendChild(el('i', '', situacion(b)));
      a.appendChild(img); a.appendChild(d); lista.appendChild(a);
    });
    if (typeof m.whatsapp === 'string' && m.whatsapp.indexOf('https://wa.me/') === 0) {
      var w = el('a', 'wa', 'Seguir por WhatsApp');
      w.href = m.whatsapp; w.target = '_blank'; w.rel = 'noopener noreferrer';
      lista.appendChild(w);
    }
  }
  // El email va directo al pedido de búsqueda (/api/book-request): no entra en la charla ni queda en el navegador.
  // El casillero se reutiliza entre dibujos, así no se borra lo que la persona está escribiendo.
  function pedirCorreo(m) {
    if (correo && correo.de === m) { lista.appendChild(correo.nodo); return; }
    var f = el('form', 'correo'), rotulo = el('label', '', 'Dejame tu email y te mandamos las opciones, con precio y plazo, en menos de 48 horas.');
    var dato = el('input'), b = el('button', '', 'Enviar'), aviso = el('p');
    var c = correo = { de: m, nodo: f };
    rotulo.insertBefore(el('b', '', '¿No querés esperar?'), rotulo.firstChild);
    rotulo.htmlFor = dato.id = 'tulio-email';
    dato.type = 'email'; dato.required = true; dato.maxLength = 254; dato.autocomplete = 'email'; dato.placeholder = 'tu@email.com';
    b.type = 'submit'; aviso.setAttribute('role', 'alert'); aviso.hidden = true;
    [rotulo, dato, b, aviso].forEach(function (n) { f.appendChild(n); });
    f.onsubmit = function (e) {
      e.preventDefault();
      if (b.disabled) return;
      b.disabled = true; aviso.hidden = true;
      fetch('/api/book-request', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ request_type: 'sin-resultados', query: c.de.busca, reply_contact: dato.value.trim(), details: 'Pedido hecho con Tulio, con respuesta por email.', source_url: location.origin + location.pathname })
      })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (!r.received) throw new Error(r.error || '');
          delete c.de.busca; c.de.enviado = true; if (correo === c) correo = null;
          charla.push({ de: 'amadito', texto: 'Listo, tu pedido quedó anotado' + (r.request_code ? ' con el código ' + r.request_code : '') + '. En menos de 48 horas te mandamos las opciones por email' + (r.confirmation_sent ? '; recién te enviamos una copia del pedido' : '') + '. Si querés, seguimos mirando libros.' });
          guardar(); dibujar();
          lista.scrollTop = lista.scrollHeight;
          enfocar();
        })
        .catch(function (error) {
          b.disabled = false; aviso.hidden = false;
          aviso.textContent = error && error.name === 'Error' && error.message || 'No pudimos enviarlo. Probá de nuevo o seguí por WhatsApp.';
        });
    };
    lista.appendChild(f);
  }
  function boton(rotulo, pregunta) {
    var b = el('button', '', rotulo);
    b.type = 'button';
    b.onclick = function () { preguntar(pregunta); };
    return b;
  }
  // Deja a la vista desde la última pregunta, para leer la respuesta desde el principio.
  function alFinal() {
    var p = raiz.querySelectorAll('.m.p'), u = p[p.length - 1];
    lista.scrollTop = u ? u.offsetTop - lista.offsetTop - 8 : 0;
  }
  function dibujar() {
    lista.textContent = '';
    pintar({ de: 'amadito', texto: 'Hola, soy Tulio, el gato de la librería. Preguntame lo que quieras: te ayudo a elegir, te digo cuánto demora un libro, por qué cuesta lo que cuesta y cómo pagarlo. Si no lo tenemos, te lo buscamos.' });
    if (!charla.length) {
      var ideas = el('div', 'ideas');
      IDEAS.forEach(function (t) { ideas.appendChild(boton(t, t)); });
      lista.appendChild(ideas);
    }
    atajos.hidden = !charla.length;
    // Un solo casillero de email a la vista: el del último libro que quedó por buscar.
    var ultimo = charla.filter(function (m) { return m.busca; }).pop();
    charla.forEach(function (m) { pintar(m); if (m === ultimo && !espera) pedirCorreo(m); });
    if (espera) dibujarEspera();
    alFinal();
  }
  // La espera muestra lo que Tulio va haciendo y los libros que encuentra. Si buscó un libro y tarda, ofrece seguir por email.
  function dibujarEspera() {
    var caja = el('div', 'espera');
    espera.pasos.forEach(function (t) { caja.appendChild(el('p', '', t)); });
    if (espera.libros.length) {
      var fila = el('div', 'vistos');
      espera.libros.forEach(function (b) {
        if (!propia(b.tapa)) return;
        var d = el('div'), img = el('img');
        img.src = b.tapa; img.alt = '';
        img.onerror = function () { img.remove(); };
        d.appendChild(img); d.appendChild(el('span', '', b.titulo)); fila.appendChild(d);
      });
      caja.appendChild(fila);
    }
    lista.appendChild(caja);
    if (espera.enviado || !espera.buscaLibro || !espera.tarda) return;
    if (espera.abierto) { pedirCorreo(espera); return; }
    var b = el('button', 'luego', '¿No querés esperar? Te escribo por email');
    b.type = 'button';
    b.onclick = function () {
      espera.abierto = true; dibujar();
      var dato = correo.nodo.querySelector('input');
      dato.focus(); correo.nodo.scrollIntoView({ block: 'nearest' });
    };
    lista.appendChild(b);
  }
  // Redibuja sin sacar el cursor ni mover la pantalla si la persona está escribiendo su email.
  function redibujar() {
    var activo = raiz.activeElement, escribe = correo && activo && correo.nodo.contains(activo);
    dibujar();
    if (escribe) { activo.focus({ preventScroll: true }); correo.nodo.scrollIntoView({ block: 'nearest' }); }
    return escribe;
  }
  function avanzar(x) {
    if (!espera) return;
    if (x.paso === 'busca') { espera.pasos.push('Busco «' + x.que + '» en el catálogo'); if (x.libro) espera.buscaLibro = true; }
    else if (x.paso === 'encontro') { espera.pasos.push('Encontré estos, los reviso para vos'); espera.libros = x.libros || []; }
    else if (x.paso === 'nada') espera.pasos.push('Con «' + x.que + '» no aparece, sigo viendo');
    else if (x.paso === 'lee') espera.pasos.push('Leo la ficha de «' + x.que + '»');
    else return;
    espera.pasos = espera.pasos.slice(-4);
    redibujar();
  }
  // Lee la respuesta línea por línea: cada paso en cuanto llega y, al final, la respuesta completa.
  function leer(r) {
    if (!r.body || !/ndjson/.test(r.headers.get('content-type') || '')) return r.json();
    var lector = r.body.getReader(), deco = new TextDecoder(), resto = '', fin = null;
    function seguir(t) {
      resto += deco.decode(t.value || new Uint8Array(), { stream: !t.done });
      var partes = resto.split('\n');
      resto = partes.pop();
      partes.forEach(function (p) { if (!p) return; var x = JSON.parse(p); if (x.fin) fin = x.fin; else avanzar(x); });
      if (!t.done) return lector.read().then(seguir);
      if (!fin) throw new Error('cortado');
      return fin;
    }
    return lector.read().then(seguir);
  }
  function guardar() {
    charla = charla.slice(-30);
    try { sessionStorage.setItem(GUARDADO, JSON.stringify(charla)); } catch (e) { /* sigue sin guardar */ }
  }
  function preguntar(texto) {
    texto = String(texto || '').trim();
    if (!texto || ocupado) return;
    ocupado = true; enviar.disabled = true;
    charla.push({ de: 'persona', texto: texto });
    var mia = espera = { busca: texto.slice(0, 280), pasos: ['Leo tu pregunta: tardo unos 10 segundos'], libros: [] };
    var demora = setTimeout(function () { mia.tarda = true; if (mia.buscaLibro) redibujar(); }, 5000);
    guardar(); dibujar();
    fetch('/api/amadito', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pasos: true, pagina: location.pathname, mensajes: charla.slice(-16).map(function (m) { return { de: m.de, texto: m.memoria || m.texto }; }) })
    })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return leer(r); })
      .then(function (r) { return { de: 'amadito', texto: r.texto, memoria: r.memoria, libros: r.libros, whatsapp: r.whatsapp, busca: r.busca }; })
      .catch(function () { return { de: 'amadito', texto: 'No pude responder. Probá de nuevo en un ratito.' }; })
      .then(function (m) {
        clearTimeout(demora);
        // Si abrió el casillero mientras esperaba, sigue ahí con lo que escribió; si ya lo mandó, no se pide otra vez.
        if (mia.enviado) delete m.busca;
        else if (mia.abierto) { m.busca = m.busca || mia.busca; if (correo && correo.de === mia) correo.de = m; }
        charla.push(m);
        espera = null; ocupado = false; enviar.disabled = false;
        guardar();
        if (!redibujar() && !caja.hidden) enfocar();
      });
  }
  // En el celular, enfocar el campo abre el teclado y tapa las preguntas: se enfoca la charla.
  function enfocar() { (window.matchMedia && matchMedia('(pointer:coarse)').matches ? lista : campo).focus({ preventScroll: true }); }
  function abrir(si) {
    caja.hidden = !si; gato.hidden = si; callar();
    if (si) { dibujar(); enfocar(); } else cara.focus({ preventScroll: true });
  }
  ATAJOS.forEach(function (a) { atajos.appendChild(boton(a[0], a[1])); });
  // El globo invita unos segundos y se retira; si la persona lo cierra o ya conversó, no vuelve en esa visita.
  var turno = 0, reloj = 0, CALLADO = 'amadito_callado';
  function callar(siempre) {
    clearInterval(reloj); globo.hidden = true;
    if (siempre !== false) try { sessionStorage.setItem(CALLADO, '1'); } catch (e) { /* sigue */ }
  }
  function invitar() {
    try { if (sessionStorage.getItem(CALLADO) || charla.length) return; } catch (e) { /* invita igual */ }
    var texto = $('.globo b');
    texto.textContent = GLOBOS[0]; globo.hidden = false;
    reloj = setInterval(function () { turno += 1; if (turno >= GLOBOS.length) callar(false); else texto.textContent = GLOBOS[turno]; }, 5000);
  }
  setTimeout(function () { if (caja.hidden) invitar(); }, 1500);
  $('.globo .no').onclick = function () { callar(); };
  cara.onclick = $('.globo .ir').onclick = function () { abrir(true); };
  $('.x').onclick = function () { abrir(false); };
  raiz.addEventListener('keydown', function (e) { if (e.code === 'Escape' && !caja.hidden) abrir(false); });
  campo.addEventListener('keydown', function (e) {
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.shiftKey && !e.isComposing) { e.preventDefault(); formulario.requestSubmit(); }
  });
  formulario.onsubmit = function (e) {
    e.preventDefault();
    if (ocupado) return;
    var t = campo.value;
    campo.value = '';
    preguntar(t);
  };
  // La barra de compra de la ficha y el aviso de cookies ocupan el borde de abajo: el gato sube.
  function acomodar() {
    var aviso = document.getElementById('amado-consent'), alto = document.body.classList.contains('has-buy-bar') ? 72 : 0;
    if (aviso && aviso.offsetHeight) alto += aviso.offsetHeight + 12;
    host.style.setProperty('--sube', alto + 'px');
  }
  acomodar();
  new MutationObserver(acomodar).observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true });
})();

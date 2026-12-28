// Amadito, el asistente virtual de la librería. Se carga para quien está en la prueba (functions/_shared/amadito.js).
(function () {
  'use strict';
  if (window.__amadito) return;
  window.__amadito = true;
  var GUARDADO = 'amadito_charla', charla = [], ocupado = false;
  try { charla = JSON.parse(sessionStorage.getItem(GUARDADO) || '[]'); if (!Array.isArray(charla)) charla = []; } catch (e) { charla = []; }
  var host = document.createElement('div');
  host.id = 'amadito';
  document.body.appendChild(host);
  var raiz = host.attachShadow({ mode: 'open' });
  raiz.innerHTML = '<style>' +
    '*{box-sizing:border-box}[hidden]{display:none!important}' +
    '.gato,.caja{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#18120e}' +
    '.gato{position:fixed;left:1rem;bottom:calc(1rem + var(--sube,0px) + env(safe-area-inset-bottom,0px));z-index:55;display:flex;align-items:center;gap:.55rem;height:56px;padding:0 1rem 0 .35rem;border:1px solid #d8c9b8;border-radius:999px;background:#fffcf6;box-shadow:0 4px 14px rgba(24,18,14,.18);font-size:.95rem;font-weight:700;cursor:pointer}' +
    '.gato img,.cab img{width:46px;height:46px;border-radius:50%;background:#fff}' +
    'button:focus-visible,a:focus-visible,textarea:focus-visible,.lista:focus-visible{outline:3px solid #b4442b;outline-offset:2px}' +
    '.caja{position:fixed;left:1rem;bottom:1rem;z-index:1100;width:380px;height:min(620px,calc(100dvh - 2rem));display:flex;flex-direction:column;background:#fffcf6;border:1px solid #d8c9b8;border-radius:1rem;overflow:hidden;box-shadow:0 12px 40px rgba(24,18,14,.28);font-size:1rem;line-height:1.45}' +
    '@media(max-width:560px){.caja{left:0;right:0;bottom:0;width:100%;height:88dvh;border-radius:1rem 1rem 0 0}}' +
    '.cab{display:flex;align-items:center;gap:.6rem;padding:.6rem .7rem;background:#18120e;color:#fff}.cab strong{display:block;font-size:1.05rem}.cab span{font-size:.8rem;color:#e6dccf}' +
    '.x{margin-left:auto;width:44px;height:44px;border:0;border-radius:.6rem;background:transparent;color:#fff;font-size:1.6rem;line-height:1;cursor:pointer}' +
    '.lista{flex:1;overflow-y:auto;padding:.9rem;display:flex;flex-direction:column;gap:.6rem;overscroll-behavior:contain}' +
    '.m{max-width:88%;padding:.6rem .8rem;border-radius:.9rem;white-space:pre-wrap;overflow-wrap:anywhere}.m.a{align-self:flex-start;background:#f1e8dc}.m.p{align-self:flex-end;background:#b4442b;color:#fff}.m.e{color:#5d5248;font-style:italic}' +
    '.libro{display:flex;gap:.7rem;padding:.6rem;border:1px solid #e2d6c6;border-radius:.8rem;background:#fff;color:inherit;text-decoration:none}.libro img{width:62px;height:93px;object-fit:contain;background:#f3efe8;border-radius:.35rem;flex:none}.libro b{display:block;font-size:.95rem;line-height:1.3}.libro small{display:block;color:#5d5248;font-size:.84rem}.libro em{display:block;margin-top:.25rem;font-style:normal;font-weight:800}.libro i{display:block;margin-top:.15rem;font-style:normal;font-size:.84rem;color:#8f4436;font-weight:700}' +
    '.wa{align-self:flex-start;display:inline-flex;align-items:center;min-height:46px;padding:.6rem 1rem;border-radius:.7rem;background:#0c7a43;color:#fff;font-weight:700;text-decoration:none}' +
    '.ideas{display:flex;flex-wrap:wrap;gap:.45rem}.ideas button{min-height:44px;padding:.5rem .8rem;border:1px solid #cdbba6;border-radius:999px;background:#fff;color:#18120e;font:inherit;font-size:.9rem;cursor:pointer;text-align:left}' +
    'form{display:flex;gap:.5rem;padding:.6rem;border-top:1px solid #e2d6c6;background:#fff}textarea{flex:1;min-width:0;min-height:46px;max-height:110px;padding:.65rem .7rem;border:1px solid #8d7f70;border-radius:.7rem;font:inherit;font-size:16px;resize:none;color:#18120e;background:#fff}form button{min-width:84px;border:0;border-radius:.7rem;background:#b4442b;color:#fff;font:inherit;font-weight:700;cursor:pointer}form button:disabled{opacity:.55}' +
    '.pie{margin:0;padding:0 .7rem .6rem;background:#fff;font-size:.76rem;color:#5d5248}.pie a{color:#8f4436}' +
    '</style>' +
    '<button class="gato" type="button" aria-haspopup="dialog"><img src="/icon-192.png" alt="" width="46" height="46"><span>Preguntale a Amadito</span></button>' +
    '<section class="caja" role="dialog" aria-label="Conversación con Amadito" hidden><header class="cab"><img src="/icon-192.png" alt="" width="46" height="46"><div><strong>Amadito</strong><span>Asistente virtual de Amado Libros</span></div><button class="x" type="button" aria-label="Cerrar">×</button></header>' +
    '<div class="lista" role="log" aria-live="polite" aria-label="Mensajes" tabindex="0"></div>' +
    '<form><textarea rows="1" maxlength="600" aria-label="Escribile a Amadito" placeholder="¿Qué te gusta leer?"></textarea><button type="submit">Enviar</button></form>' +
    '<p class="pie">Los precios y plazos valen según la ficha. Tus datos personales, mejor por WhatsApp. <a href="/privacidad/">Privacidad</a></p></section>';
  function $(s) { return raiz.querySelector(s); }
  var gato = $('.gato'), caja = $('.caja'), lista = $('.lista'), campo = $('textarea'), formulario = $('form'), enviar = $('form button');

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
  // Deja a la vista desde la última pregunta, para leer la respuesta desde el principio.
  function alFinal() {
    var p = raiz.querySelectorAll('.m.p'), u = p[p.length - 1];
    lista.scrollTop = u ? u.offsetTop - lista.offsetTop - 8 : 0;
  }
  function dibujar() {
    lista.textContent = '';
    pintar({ de: 'amadito', texto: 'Hola, soy Amadito. Contame qué buscás, para quién es o qué te gusta leer, y te muestro libros de la librería.' });
    if (!charla.length) {
      var ideas = el('div', 'ideas');
      ['Un regalo para alguien que ama la historia', 'Algo para leer en vacaciones', '¿Cómo funciona un encargo?'].forEach(function (t) {
        var b = el('button', '', t);
        b.type = 'button';
        b.onclick = function () { preguntar(t); };
        ideas.appendChild(b);
      });
      lista.appendChild(ideas);
    }
    charla.forEach(pintar);
    alFinal();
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
    guardar(); dibujar();
    lista.appendChild(el('div', 'm a e', 'Amadito está revisando los estantes…'));
    alFinal();
    fetch('/api/amadito', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pagina: location.pathname, mensajes: charla.slice(-16).map(function (m) { return { de: m.de, texto: m.memoria || m.texto }; }) })
    })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (r) { charla.push({ de: 'amadito', texto: r.texto, memoria: r.memoria, libros: r.libros, whatsapp: r.whatsapp }); })
      .catch(function () { charla.push({ de: 'amadito', texto: 'No pude responder. Probá de nuevo en un ratito.' }); })
      .then(function () {
        ocupado = false; enviar.disabled = false;
        guardar(); dibujar();
        if (!caja.hidden) campo.focus({ preventScroll: true });
      });
  }
  function abrir(si) {
    caja.hidden = !si; gato.hidden = si;
    if (si) { dibujar(); campo.focus({ preventScroll: true }); } else gato.focus({ preventScroll: true });
  }
  gato.onclick = function () { abrir(true); };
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

// Búsqueda por foto de tapa (página /buscar-por-foto/). Achica la foto en el teléfono antes de subirla y muestra lo
// que devuelve /api/buscar-foto. Si la función está apagada o falla, la página queda con la búsqueda por texto y WhatsApp.
(function () {
  'use strict';
  var LADO = 1024, CALIDAD = 0.82, MAX_BYTES = 1500000, TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
  var zona = document.getElementById('foto-zona');
  if (!zona) return;
  var archivo = document.getElementById('foto-archivo'), estado = document.getElementById('foto-estado');
  var caja = document.getElementById('foto-resultado'), texto = document.getElementById('foto-texto'), leido = document.getElementById('foto-leido');
  var libros = document.getElementById('foto-libros'), wa = document.getElementById('foto-wa'), buscar = document.getElementById('foto-buscar');
  var waInicial = wa.getAttribute('href');
  var SIN_SERVICIO = 'Ahora no pude leer la foto. Podés buscar por título acá abajo o mandarnos la foto por WhatsApp y te lo buscamos.';

  fetch('/api/buscar-foto', { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { if (d && d.activa === true) zona.hidden = false; })
    .catch(function () {});

  // Achica al lado mayor de 1024 px y vuelve a codificar en JPEG: pesa poco en 4G y no lleva los datos de la cámara
  // (ubicación, modelo del teléfono).
  function achicar(file) {
    return new Promise(function (ok, mal) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var k = Math.min(1, LADO / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * k));
          c.height = Math.max(1, Math.round(img.naturalHeight * k));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          c.toBlob(function (b) { b ? ok(b) : mal(new Error('canvas')); }, 'image/jpeg', CALIDAD);
        } catch (e) { URL.revokeObjectURL(url); mal(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); mal(new Error('imagen')); };
      img.src = url;
    });
  }

  function pesos(n) { return '$ ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function nodo(tag, t) { var e = document.createElement(tag); if (t) e.textContent = t; return e; }
  function urlPropia(u, prefijo) { return typeof u === 'string' && u.indexOf(prefijo) === 0 && u.indexOf('//') !== 0 ? u : ''; }

  function tarjeta(x) {
    var href = urlPropia(x.url, '/libro/');
    if (!href) return null;
    var a = nodo('a'); a.className = 'foto-libro'; a.href = href;
    var img = nodo('img'); img.alt = ''; img.loading = 'lazy'; img.width = 70; img.height = 105; img.src = urlPropia(x.tapa, '/book-cover/') || '/icon-192.png';
    var d = nodo('div');
    d.appendChild(nodo('b', x.titulo));
    if (x.autor) d.appendChild(nodo('small', x.autor));
    if (x.precio) d.appendChild(nodo('em', pesos(x.precio)));
    d.appendChild(nodo('i', x.situacion === 'en stock' ? 'En stock en Montevideo' : x.situacion === 'por encargo' ? (x.plazo_dias ? 'Por encargo, ' + x.plazo_dias + ' días' : 'Por encargo') : 'Te pasamos precio y plazo'));
    a.appendChild(img); a.appendChild(d);
    return a;
  }

  function mostrar(d) {
    texto.textContent = d && d.texto ? d.texto : SIN_SERVICIO;
    var l = d && d.leido, partes = l ? [l.titulo, l.autor, l.editorial, l.isbn ? 'ISBN ' + l.isbn : ''].filter(Boolean) : [];
    leido.hidden = !partes.length;
    leido.textContent = partes.length ? 'En tu foto leí: ' + partes.join(' · ') : '';
    libros.textContent = '';
    ((d && d.libros) || []).slice(0, 4).forEach(function (x) { var t = tarjeta(x); if (t) libros.appendChild(t); });
    wa.href = d && /^https:\/\/wa\.me\//.test(d.whatsapp || '') ? d.whatsapp : waInicial;
    buscar.href = urlPropia(d && d.buscar, '/catalogo') || '/catalogo';
    caja.hidden = false;
  }

  archivo.addEventListener('change', function () {
    var file = archivo.files && archivo.files[0];
    if (!file) return;
    zona.classList.add('ocupada');
    caja.hidden = true;
    estado.textContent = 'Leyendo la tapa…';
    achicar(file)
      .catch(function () { if (TIPOS.indexOf(file.type) >= 0 && file.size <= MAX_BYTES) return file; throw new Error('imagen'); })
      .then(function (b) {
        if (b.size > MAX_BYTES) throw new Error('grande');
        return fetch('/api/buscar-foto', { method: 'POST', headers: { 'Content-Type': b.type || 'image/jpeg' }, body: b });
      })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(mostrar)
      .catch(function () { mostrar(null); })
      .then(function () { estado.textContent = ''; zona.classList.remove('ocupada'); archivo.value = ''; });
  });
})();

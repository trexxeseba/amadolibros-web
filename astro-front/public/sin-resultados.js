// Búsqueda sin resultados: el cliente deja su WhatsApp o correo y queda
// registrado como pedido de búsqueda (/api/book-request), sin salir de la
// página. No manda eventos de analítica ni guarda el contacto en el navegador.
(function () {
  var form = document.querySelector('.rescue-form');
  if (!form || typeof fetch !== 'function') return;
  var status = form.querySelector('.rescue-status');
  var button = form.querySelector('button[type="submit"]');
  var contact = form.querySelector('input[name="reply_contact"]');
  var nameField = form.querySelector('input[name="contact_name"]');
  var sending = false;
  var picked = '';

  // Opciones del exterior: "dame unos segundos" y hasta 5 libros para elegir.
  // Lo elegido viaja en el pedido de búsqueda. Si no hay opciones, el bloque
  // se oculta y queda el formulario de siempre.
  (function () {
    var box = document.querySelector('.abroad');
    if (!box) return;
    var wait = box.querySelector('.abroad-wait');
    var title = box.querySelector('.abroad-title');
    var list = box.querySelector('.abroad-list');
    var pickedNote = document.querySelector('.abroad-picked');
    var query = box.getAttribute('data-query') || '';
    var MIN_WAIT_MS = 2500;
    var startedAt = Date.now();
    box.hidden = false;

    function el(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    // Libros nuestros en stock: el mismo título en español u otros del autor.
    function renderOurs(ours) {
      var block = box.querySelector('.ours');
      if (!block || !ours.length) return;
      var same = ours.some(function (book) { return book.same; });
      block.querySelector('.ours-title').textContent = same
        ? 'Lo tenemos en español, listo para entregar'
        : 'De este autor tenemos en stock';
      ours.filter(function (book) { return !same || book.same; }).forEach(function (book) {
        var item = el('li');
        var link = el('a');
        link.href = book.href;
        var img = document.createElement('img');
        img.src = book.cover;
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
        link.appendChild(img);
        link.appendChild(el('strong', '', book.title));
        if (book.price) link.appendChild(el('span', '', '$ ' + Number(book.price).toLocaleString('es-UY')));
        item.appendChild(link);
        block.querySelector('.ours-list').appendChild(item);
      });
      block.hidden = false;
    }

    function render(options, ours) {
      wait.hidden = true;
      if (!options.length && !ours.length) { box.hidden = true; return; }
      renderOurs(ours);
      title.hidden = !options.length;
      options.forEach(function (option) {
        var item = el('li');
        var cover = el('div', 'abroad-cover');
        if (option.cover) {
          var img = document.createElement('img');
          img.src = option.cover;
          img.alt = '';
          img.loading = 'lazy';
          img.referrerPolicy = 'no-referrer';
          img.onerror = function () { cover.textContent = 'Sin foto de tapa'; };
          cover.appendChild(img);
        } else {
          cover.textContent = 'Sin foto de tapa';
        }
        item.appendChild(cover);
        item.appendChild(el('span', 'abroad-name', option.title));
        var meta = [option.author, option.year].filter(Boolean).join(' · ');
        if (meta) item.appendChild(el('span', 'abroad-meta', meta));
        var button = el('button', 'abroad-pick', 'Quiero este');
        button.type = 'button';
        button.addEventListener('click', function () {
          Array.prototype.forEach.call(list.children, function (li) {
            li.classList.remove('is-picked');
            li.querySelector('.abroad-pick').textContent = 'Quiero este';
          });
          item.classList.add('is-picked');
          button.textContent = 'Elegido';
          picked = (option.title + (option.author ? ' — ' + option.author : '') + (option.year ? ' (' + option.year + ')' : '')).slice(0, 290);
          if (pickedNote) {
            pickedNote.hidden = false;
            pickedNote.textContent = 'Elegiste «' + option.title + '». Dejanos tu WhatsApp o correo y te pasamos precio y plazo en menos de 48 horas.';
          }
          (nameField && !nameField.value.trim() ? nameField : contact).focus();
        });
        item.appendChild(button);
        list.appendChild(item);
      });
    }

    function finish(options, ours) {
      var left = MIN_WAIT_MS - (Date.now() - startedAt);
      setTimeout(function () { render(options, ours); }, left > 0 ? left : 0);
    }

    fetch('/api/opciones-exterior?q=' + encodeURIComponent(query), { headers: { Accept: 'application/json' } })
      .then(function (response) { return response.ok ? response.json() : { options: [] }; })
      .then(function (body) { finish(Array.isArray(body && body.options) ? body.options.slice(0, 5) : [], Array.isArray(body && body.ours) ? body.ours : []); })
      .catch(function () { finish([], []); });
  })();


  // Búsqueda en vivo: con el pedido ya registrado, Claude busca ejemplares a
  // la venta afuera y acá se muestran con foto. Tarda uno o dos minutos; si
  // falla o el cliente se va, el pedido queda y le escribimos igual.
  function searchLive(code) {
    // Las sugerencias del catálogo abierto ceden el lugar a la búsqueda real.
    var suggestions = document.querySelector('.abroad');
    if (suggestions) suggestions.hidden = true;
    var box = document.createElement('div');
    box.className = 'live';
    box.setAttribute('aria-live', 'polite');
    form.parentNode.insertBefore(box, form.nextSibling);
    var steps = [
      'Listo, ya lo estamos buscando en librerías del exterior. Quedate un momento: en uno o dos minutos te mostramos lo que encontramos.',
      'Estamos revisando ejemplares nuevos y usados, con fotos.',
      'Ya casi: estamos eligiendo las mejores opciones para vos.',
    ];
    var step = 0;
    var wait = document.createElement('p');
    wait.className = 'live-wait';
    var spinner = document.createElement('span');
    spinner.className = 'live-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    var waitText = document.createElement('span');
    waitText.textContent = steps[0];
    wait.appendChild(spinner);
    wait.appendChild(waitText);
    box.appendChild(wait);
    show('Recibimos tu pedido. Tu código es ' + code + '. Te pasamos precio y plazo en menos de 48 horas.', false);
    var ticker = setInterval(function () {
      step = Math.min(step + 1, steps.length - 1);
      waitText.textContent = steps[step];
    }, 25000);
    var done = false;

    function finish(body) {
      if (done) return;
      done = true;
      clearInterval(ticker);
      box.removeChild(wait);
      var status = body && body.status;
      if (status === 'found' && body.options && body.options.length) {
        renderLive(box, body);
      } else if (status === 'not_found') {
        box.appendChild(text('p', 'live-note', 'Por ahora no aparecen ejemplares a la venta. Lo seguimos buscando y te escribimos apenas aparezca uno.'));
      } else {
        box.appendChild(text('p', 'live-note', 'Seguimos buscando y te escribimos con las opciones apenas las tengamos.'));
      }
    }

    function poll(tries) {
      if (done) return;
      if (tries <= 0) { finish({ status: 'later' }); return; }
      setTimeout(function () {
        fetch('/api/buscar-ahora?code=' + encodeURIComponent(code), { headers: { Accept: 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (b) { if (b && b.status && b.status !== 'searching' && b.status !== 'none') finish(b); else poll(tries - 1); })
          .catch(function () { poll(tries - 1); });
      }, 15000);
    }

    fetch('/api/buscar-ahora', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ code: code }),
    }).then(function (r) { return r.text(); })
      .then(function (raw) {
        var b = null;
        try { b = JSON.parse(String(raw || '').trim()); } catch (e) { b = null; }
        if (b && b.status === 'searching') { poll(16); return; }
        finish(b);
      })
      .catch(function () { poll(16); });
  }

  function text(tag, className, value) {
    var node = document.createElement(tag);
    node.className = className;
    node.textContent = value;
    return node;
  }

  function renderLive(box, body) {
    box.appendChild(text('h3', 'live-title', 'Estos te los podemos conseguir en unos días'));
    var list = document.createElement('ul');
    list.className = 'live-list';
    body.options.forEach(function (option) {
      var item = document.createElement('li');
      item.className = 'live-card';
      if (option.image) {
        var img = document.createElement('img');
        img.src = option.image;
        img.alt = option.title || '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
        item.appendChild(img);
        if (option.reference) item.appendChild(text('span', 'live-ref', 'Imagen de referencia'));
      }
      var info = document.createElement('div');
      info.className = 'live-info';
      info.appendChild(text('strong', 'live-name', option.title || ''));
      if (option.details) info.appendChild(text('span', 'live-meta', option.details));
      if (option.condition) info.appendChild(text('span', 'live-meta', option.condition));
      var want = document.createElement('a');
      want.className = 'live-want';
      want.href = option.whatsapp;
      want.target = '_blank';
      want.rel = 'noopener';
      want.textContent = 'Quiero este';
      info.appendChild(want);
      item.appendChild(info);
      list.appendChild(item);
    });
    box.appendChild(list);
    box.appendChild(text('p', 'live-note', 'Vienen del exterior. Te confirmamos el precio y el plazo por WhatsApp, sin compromiso.'));
    if (body.page) {
      var keep = document.createElement('a');
      keep.className = 'live-keep';
      keep.href = body.page;
      keep.textContent = 'Ver y guardar estas opciones';
      box.appendChild(keep);
    }
  }

  function validContact(value) {
    var v = String(value || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return true;
    var digits = v.replace(/\D/g, '');
    return /^\+?[\d ().-]+$/.test(v) && digits.length >= 8 && digits.length <= 15;
  }

  // El cliente guarda su pedido en su propio WhatsApp: con su número se abre el
  // chat consigo mismo; si dejó correo, elige él dónde guardarlo.
  function saveLink(value, code) {
    var digits = value.indexOf('@') >= 0 ? '' : value.replace(/\D/g, '');
    if (/^0?9\d{7}$/.test(digits)) digits = '598' + digits.replace(/^0/, '');
    else if (/^00/.test(digits)) digits = digits.slice(2);
    if (!/^[1-9]\d{9,14}$/.test(digits)) digits = '';
    var message = 'Mi pedido en Amado Libros\nLibro: ' + (picked || form.getAttribute('data-query') || '') +
      '\nCódigo: ' + code + '\nMe pasan precio y plazo en menos de 48 horas.\nWhatsApp de Amado Libros: https://wa.me/59899841325';
    var link = document.createElement('a');
    link.className = 'rescue-save';
    link.href = 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Guardar mi pedido en mi WhatsApp';
    form.parentNode.insertBefore(link, form.nextSibling);
  }

  function show(message, isError) {
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  form.addEventListener('input', function () {
    if (status.classList.contains('is-error')) show('', false);
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (sending) return;
    if (nameField && nameField.value.trim().length < 2) {
      show('Decinos tu nombre, así sabemos a quién le escribimos.', true);
      nameField.focus();
      return;
    }
    if (!validContact(contact.value)) {
      show('Escribí un WhatsApp (por ejemplo 099 123 456) o un correo.', true);
      contact.focus();
      return;
    }
    sending = true;
    button.disabled = true;
    button.textContent = 'Enviando…';
    show('', false);
    var data = new FormData(form);
    fetch('/api/book-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        request_type: 'sin-resultados',
        query: picked || form.getAttribute('data-query') || '',
        urgent: Boolean(data.get('urgent')),
        reply_contact: String(data.get('reply_contact') || '').trim(),
        contact_name: String(data.get('contact_name') || '').trim(),
        details: picked
          ? 'Buscó «' + (form.getAttribute('data-query') || '') + '» y eligió una de las opciones por encargo: ' + picked + '. Avisar también si entra en stock.'
          : 'Pidió opciones desde la búsqueda sin resultados. Avisar también si entra en stock.',
        source_url: window.location.href,
        website: String(data.get('website') || ''),
      }),
    }).then(function (response) {
      return response.json().catch(function () { return null; }).then(function (body) {
        return { status: response.status, body: body };
      });
    }).then(function (result) {
      var body = result.body || {};
      if (body.received) {
        form.classList.add('is-done');
        if (body.request_code) {
          saveLink(contact.value.trim(), body.request_code);
          searchLive(body.request_code);
        } else {
          show('Listo, ya lo estamos buscando. Te pasamos precio y plazo en menos de 48 horas.', false);
        }
        return;
      }
      throw new Error(body.error || '');
    }).catch(function (error) {
      sending = false;
      button.disabled = false;
      button.textContent = 'Buscámelo';
      show((error && error.message) || 'No pudimos enviarlo. Probá de nuevo o escribinos por WhatsApp.', true);
    });
  });
})();

// Búsqueda sin resultados: el cliente deja su WhatsApp o correo y queda
// registrado como pedido de búsqueda (/api/book-request), sin salir de la
// página. No manda eventos de analítica ni guarda el contacto en el navegador.
(function () {
  var form = document.querySelector('.rescue-form');
  if (!form || typeof fetch !== 'function') return;
  var status = form.querySelector('.rescue-status');
  var button = form.querySelector('button[type="submit"]');
  var contact = form.querySelector('input[name="reply_contact"]');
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

    function render(options) {
      wait.hidden = true;
      if (!options.length) { box.hidden = true; return; }
      title.hidden = false;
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
            pickedNote.textContent = 'Elegiste «' + option.title + '». Dejanos tu WhatsApp o correo y te confirmamos precio y demora del encargo.';
          }
          contact.focus();
        });
        item.appendChild(button);
        list.appendChild(item);
      });
    }

    function finish(options) {
      var left = MIN_WAIT_MS - (Date.now() - startedAt);
      setTimeout(function () { render(options); }, left > 0 ? left : 0);
    }

    fetch('/api/opciones-exterior?q=' + encodeURIComponent(query), { headers: { Accept: 'application/json' } })
      .then(function (response) { return response.ok ? response.json() : { options: [] }; })
      .then(function (body) { finish(Array.isArray(body && body.options) ? body.options.slice(0, 5) : []); })
      .catch(function () { finish([]); });
  })();

  function validContact(value) {
    var v = String(value || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return true;
    var digits = v.replace(/\D/g, '');
    return /^\+?[\d ().-]+$/.test(v) && digits.length >= 8 && digits.length <= 15;
  }

  function show(message, isError) {
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (sending) return;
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
        var code = body.request_code ? ' Tu código es ' + body.request_code + '.' : '';
        show('Listo, ya lo estamos buscando. Te escribimos con las opciones.' + code, false);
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

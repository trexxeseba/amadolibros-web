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
        query: form.getAttribute('data-query') || '',
        reply_contact: String(data.get('reply_contact') || '').trim(),
        contact_name: String(data.get('contact_name') || '').trim(),
        details: 'Pidió opciones desde la búsqueda sin resultados. Avisar también si entra en stock.',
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
      button.textContent = 'Quiero opciones';
      show((error && error.message) || 'No pudimos enviarlo. Probá de nuevo o escribinos por WhatsApp.', true);
    });
  });
})();

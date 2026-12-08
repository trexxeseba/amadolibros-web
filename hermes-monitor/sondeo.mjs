// Sondeo de LECTURA (08/12/2026): qué responde www.amadolibros.com/operations/vintage-renew desde GitHub. Sin credenciales, no cambia nada.
for (const url of ['https://www.amadolibros.com/operations/vintage-renew', 'https://www.amadolibros.com/', 'https://ag.sbs.com.ar/']) {
  for (const method of url.includes('renew') ? ['POST'] : ['GET']) {
    try {
      const r = await fetch(url, {method, headers: {'Content-Type': 'application/json'}, body: method === 'POST' ? '{"action":"ping"}' : undefined, redirect: 'manual'});
      const h = Object.fromEntries(['server', 'cf-ray', 'cf-mitigated', 'content-type', 'location'].map(k => [k, r.headers.get(k)]));
      const t = (await r.text()).replace(/\s+/g, ' ').slice(0, 300);
      console.log('PRUEBA', method, url, r.status, JSON.stringify(h), t);
    } catch (e) { console.log('PRUEBA', method, url, 'ERROR', e.message); }
  }
}

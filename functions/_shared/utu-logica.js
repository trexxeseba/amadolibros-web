/**
 * functions/_shared/utu-logica.js
 *
 * Lógica del control de adjudicaciones estatales (/panel/utu). Calcula
 * cobertura, duplicados, faltantes, acción recomendada y alertas a partir del
 * documento guardado en D1.
 *
 * `crearLogica` no usa nada de afuera de su propio cuerpo: el servidor la
 * importa para validar y los tests la prueban, y la página la recibe como texto
 * (crearLogica.toString()) para correr exactamente la misma lógica en el
 * navegador. No agregar imports ni referencias a variables de este archivo
 * dentro de la función.
 *
 * Nada de esto compra, cancela ni libera reservas: solo recomienda.
 */

export function crearLogica() {
  const USUARIOS = [
    { id: 'gaby', nombre: 'Gaby', rol: 'Compras y proveedores' },
    { id: 'lola', nombre: 'Lola', rol: 'Mercadería y logística' },
    { id: 'seba', nombre: 'Seba', rol: 'Decisiones y pagos' },
  ];

  const ESTADOS = [
    { id: 'reservado', txt: 'Reservado' },
    { id: 'pedido', txt: 'Pedido' },
    { id: 'pagado', txt: 'Pagado' },
    { id: 'preparacion', txt: 'En preparación' },
    { id: 'despachado', txt: 'Despachado' },
    { id: 'recibido_es', txt: 'Recibido en España' },
    { id: 'transito_uy', txt: 'En tránsito a Uruguay' },
    { id: 'recibido_uy', txt: 'Recibido en Uruguay' },
    { id: 'separado', txt: 'Separado' },
    { id: 'cancel_sol', txt: 'Cancelación solicitada' },
    { id: 'cancelado', txt: 'Cancelado' },
    { id: 'reemb_pend', txt: 'Reembolso pendiente' },
    { id: 'reembolsado', txt: 'Reembolsado' },
    { id: 'entregado', txt: 'Entregado a UTU' },
  ];
  const ESTADO_TXT = Object.fromEntries(ESTADOS.map(e => [e.id, e.txt]));
  // Ya no cuentan: no van a llegar.
  const INACTIVOS = new Set(['cancelado', 'reemb_pend', 'reembolsado']);
  // Mercadería que ya tenemos en la mano (en España o en Uruguay).
  const FIRMES = new Set(['recibido_es', 'transito_uy', 'recibido_uy', 'separado', 'entregado']);
  const EN_URUGUAY = new Set(['recibido_uy', 'separado', 'entregado']);
  const SIN_DESPACHO = new Set(['pedido', 'pagado', 'preparacion']);

  const PROVEEDORES = [
    { id: 'celesa', nombre: 'Celesa', tipo: 'reserva', sinFecha: 'reservas sin expedición confirmada', enlace: 'https://www.celesa.com/html/lib/consultas/pendientes/listaPendientes.php' },
    { id: 'arnoia', nombre: 'Arnoia', tipo: 'reserva', sinFecha: 'reservas sin fecha de servicio', enlace: 'https://www.arnoia.com/es/perfil/reservados' },
    { id: 'propio', nombre: 'Stock propio', tipo: 'propio', sinFecha: '', enlace: '' },
    { id: 'casadellibro', nombre: 'Casa del Libro', tipo: 'compra', sinFecha: '', enlace: 'https://www.casadellibro.com' },
    { id: 'pilots', nombre: 'Pilots Center', tipo: 'compra', sinFecha: '', enlace: '' },
    { id: 'buscalibre', nombre: 'Buscalibre', tipo: 'compra', sinFecha: '', enlace: 'https://www.buscalibre.com.uy' },
    { id: 'paraninfo', nombre: 'Paraninfo', tipo: 'compra', sinFecha: '', enlace: 'https://www.paraninfo.es' },
    { id: 'otro', nombre: 'Otro proveedor', tipo: 'compra', sinFecha: '', enlace: '' },
  ];
  const PROV = Object.fromEntries(PROVEEDORES.map(p => [p.id, p]));
  const PRINCIPALES = ['celesa', 'arnoia', 'propio'];

  const provNombre = id => (PROV[id] ? PROV[id].nombre : String(id || 'Proveedor'));
  const estadoInicial = provId => {
    const tipo = PROV[provId] ? PROV[provId].tipo : 'compra';
    return tipo === 'reserva' ? 'reservado' : tipo === 'propio' ? 'separado' : 'pagado';
  };
  const activo = e => !INACTIVOS.has(e.estado);
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const contar = (lista, clave) => {
    const out = {};
    for (const x of lista) out[clave(x)] = (out[clave(x)] || 0) + 1;
    return out;
  };

  /** Resumen legible de lo que hay en un título. Es lo que cada persona "firma" al verificar. */
  function firmaTitulo(doc, t) {
    const ej = doc.ejemplares.filter(e => e.tituloId === t.id && activo(e));
    const porProv = contar(ej, e => e.prov);
    const partes = Object.keys(porProv).sort().map(p => {
      const estados = contar(ej.filter(e => e.prov === p), e => e.estado);
      const det = Object.keys(estados).sort().map(s => `${ESTADO_TXT[s] || s} ${estados[s]}`).join(', ');
      return `${provNombre(p)} ${porProv[p]} (${det})`;
    });
    return `Necesarios ${t.necesarios} · ${partes.join(' · ') || 'sin ejemplares'}`;
  }

  function analizarTitulo(doc, t) {
    const ej = doc.ejemplares.filter(e => e.tituloId === t.id);
    const activos = ej.filter(activo);
    const seguros = activos.filter(e => e.estado !== 'cancel_sol');
    const nec = Number(t.necesarios) || 0;
    const faltan = Math.max(0, nec - seguros.length);
    const exceso = Math.max(0, activos.length - nec);
    const firmes = activos.filter(e => FIRMES.has(e.estado));
    const enUy = activos.filter(e => EN_URUGUAY.has(e.estado));
    const entregados = activos.filter(e => e.estado === 'entregado');
    const reservas = activos.filter(e => e.estado === 'reservado');
    const porProv = contar(activos, e => e.prov);
    const conflictos = activos.filter(e => e.conflicto);
    const cancelSinCobertura = activos.some(e => e.estado === 'cancel_sol') && seguros.length < nec;

    const firma = firmaTitulo(doc, t);
    const checks = t.checks || {};
    const validos = {};
    for (const u of USUARIOS) validos[u.id] = Boolean(checks[u.id] && checks[u.id].firma === firma);
    const verificado = USUARIOS.every(u => validos[u.id]);
    const firmasDistintas = [...new Set(USUARIOS.map(u => checks[u.id] && checks[u.id].firma).filter(Boolean))];
    const diferencia = firmasDistintas.length > 1;

    // Cuántas reservas conservar: las necesarias menos lo que ya tenemos en la
    // mano por otro lado. Hasta que una compra extra no llegue, las reservas se
    // mantienen (respaldo).
    let conservar = reservas.length;
    let liberar = 0;
    if (exceso > 0 && reservas.length) {
      conservar = Math.min(reservas.length, Math.max(0, nec - firmes.length));
      liberar = reservas.length - conservar;
    }
    const provReservas = [...new Set(reservas.map(e => provNombre(e.prov)))].join(' y ');
    const otrosPend = [...new Set(activos.filter(e => e.estado !== 'reservado' && !FIRMES.has(e.estado)).map(e => provNombre(e.prov)))];

    let accion; let nivel;
    if (faltan > 0) {
      nivel = 'rojo';
      accion = `Faltan ${plural(faltan, 'ejemplar', 'ejemplares')}: conseguir${t.alternativa ? ` (alternativa: ${t.alternativa})` : ''}.`;
    } else if (exceso > 0) {
      nivel = 'rojo';
      if (liberar > 0) accion = `Liberar ${liberar} en ${provReservas} y conservar ${conservar}.`;
      else if (reservas.length) accion = `Mantener las ${plural(reservas.length, 'reserva', 'reservas')} de ${provReservas} hasta confirmar qué llega de ${otrosPend.join(' y ') || 'la compra extra'}.`;
      else accion = `Hay ${plural(exceso, 'ejemplar', 'ejemplares')} de más: decidir cuál cancelar.`;
    } else if (activos.length && entregados.length === activos.length) {
      nivel = verificado ? 'verde' : 'amarillo';
      accion = 'Entregado a UTU.';
    } else if (activos.length && enUy.length === activos.length) {
      nivel = verificado ? 'verde' : 'amarillo';
      accion = 'Todo en Uruguay: listo para entregar.';
    } else {
      nivel = verificado ? 'verde' : 'amarillo';
      const sinDespacho = activos.filter(e => SIN_DESPACHO.has(e.estado));
      const despachados = activos.filter(e => e.estado === 'despachado');
      const enEs = activos.filter(e => e.estado === 'recibido_es');
      if (reservas.length) accion = `Confirmar expedición en ${provReservas}.`;
      else if (sinDespacho.length) accion = `Reclamar despacho a ${[...new Set(sinDespacho.map(e => provNombre(e.prov)))].join(' y ')}.`;
      else if (despachados.length) accion = 'Seguir el envío hasta que llegue.';
      else if (enEs.length) accion = 'Coordinar el transporte a Uruguay.';
      else accion = 'Esperar la llegada a Uruguay.';
      if (!activos.length && !nec) { nivel = 'gris'; accion = 'Sin movimiento.'; }
    }
    if (conflictos.length || cancelSinCobertura || diferencia) nivel = 'rojo';

    return {
      id: t.id, nec, total: activos.length, seguros: seguros.length, faltan, exceso,
      firmes: firmes.length, enUy: enUy.length, entregados: entregados.length,
      reservas: reservas.length, conservar, liberar, porProv, conflictos, cancelSinCobertura,
      firma, validos, verificado, diferencia, accion, nivel,
      problema: nivel === 'rojo',
    };
  }

  function diasRestantes(fechaLimite, hoyIso) {
    if (!fechaLimite) return null;
    const a = Date.parse(`${hoyIso}T00:00:00Z`);
    const b = Date.parse(`${fechaLimite}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.round((b - a) / 86400000);
  }

  function analizar(doc, hoyIso) {
    const titulos = doc.titulos.map(t => ({ t, a: analizarTitulo(doc, t) }));
    const activos = doc.ejemplares.filter(activo);
    const tit = id => doc.titulos.find(t => t.id === id);
    const nombreTit = id => (tit(id) ? tit(id).titulo : 'Título');
    const sum = f => titulos.reduce((s, x) => s + f(x.a), 0);
    const porProv = contar(activos.filter(e => tit(e.tituloId)), e => e.prov);
    const kpi = {
      necesarios: sum(a => a.nec),
      cubiertos: sum(a => Math.min(a.nec, a.seguros)),
      enUy: sum(a => Math.min(a.nec, a.enUy)),
      firmes: sum(a => Math.min(a.nec, a.firmes)),
      entregados: sum(a => Math.min(a.nec, a.entregados)),
      duplicados: sum(a => a.exceso),
      sinCobertura: sum(a => a.faltan),
      verificados: titulos.filter(x => x.a.verificado).length,
      porProv,
      extras: Object.entries(porProv).filter(([p]) => !PRINCIPALES.includes(p)).reduce((s, [, n]) => s + n, 0),
      dias: diasRestantes(doc.meta && doc.meta.fechaLimite, hoyIso),
    };

    const alertas = [];
    const add = (nivel, texto, tituloId) => alertas.push({ nivel, texto, tituloId: tituloId || null });
    for (const { t, a } of titulos) {
      if (a.faltan) add('rojo', `Faltan ${a.faltan} de «${t.titulo}».`, t.id);
      if (a.exceso) {
        const det = Object.entries(a.porProv).map(([p, n]) => `${provNombre(p)} ${n}`).join(' + ');
        add('rojo', `«${t.titulo}»: ${plural(a.exceso, 'ejemplar', 'ejemplares')} de más (${det} para ${a.nec}).`, t.id);
      }
      if (a.cancelSinCobertura) add('rojo', `Una cancelación dejaría sin cobertura «${t.titulo}».`, t.id);
      for (const txt of new Set(a.conflictos.map(e => `${provNombre(e.prov)} · «${t.titulo}»: ${e.conflicto}`))) add('rojo', txt, t.id);
      if (a.diferencia) {
        const quien = USUARIOS.filter(u => t.checks && t.checks[u.id]).map(u => `${u.nombre} verificó «${t.checks[u.id].firma}»`);
        add('rojo', `«${t.titulo}»: las verificaciones no coinciden. ${quien.join('; ')}.`, t.id);
      }
    }
    // Agrupadas por pedido o proveedor para que sea una línea por reclamo.
    const conflictosVistos = new Set(alertas.map(x => x.texto));
    const sinDespacho = activos.filter(e => e.estado === 'pagado' && tit(e.tituloId));
    for (const [clave, n] of Object.entries(contar(sinDespacho, e => `${e.prov}|${e.pedidoId || ''}|${e.tituloId}`))) {
      const [p, ped, tid] = clave.split('|');
      const pedido = (doc.pedidos || []).find(x => x.id === ped);
      const texto = `${provNombre(p)}: ${plural(n, 'ejemplar pagado', 'ejemplares pagados')} sin despacho${pedido ? ` (pedido ${pedido.codigo})` : ''} · «${nombreTit(tid)}».`;
      if (!conflictosVistos.has(texto)) add('amarillo', texto, tid);
    }
    const reservasSinFecha = activos.filter(e => e.estado === 'reservado' && !e.fechaServicio && tit(e.tituloId));
    for (const [p, n] of Object.entries(contar(reservasSinFecha, e => e.prov))) {
      add('amarillo', `${provNombre(p)}: ${n} ${(PROV[p] && PROV[p].sinFecha) || 'reservas sin fecha'}.`, null);
    }
    const reemb = doc.ejemplares.filter(e => e.estado === 'reemb_pend' && tit(e.tituloId));
    for (const [p, n] of Object.entries(contar(reemb, e => e.prov))) add('amarillo', `${provNombre(p)}: ${plural(n, 'reembolso pendiente', 'reembolsos pendientes')}.`, null);
    if (kpi.dias !== null && kpi.enUy < kpi.necesarios) {
      const resto = `En Uruguay hay ${kpi.enUy} de ${kpi.necesarios}.`;
      if (kpi.dias < 0) add('rojo', `El plazo venció hace ${plural(-kpi.dias, 'día', 'días')}. ${resto}`, null);
      else if (kpi.dias <= 10) add('rojo', `Quedan ${plural(kpi.dias, 'día', 'días')} para entregar. ${resto}`, null);
      else if (kpi.dias <= 30) add('amarillo', `Quedan ${kpi.dias} días para entregar. ${resto}`, null);
    }
    const orden = { rojo: 0, amarillo: 1, azul: 2, gris: 3, verde: 4 };
    alertas.sort((x, y) => orden[x.nivel] - orden[y.nivel]);

    // Respuestas de diez segundos.
    const probl = titulos.filter(x => x.a.problema);
    const r = {};
    const faltantes = titulos.filter(x => x.a.faltan);
    r.comprar = faltantes.length ? faltantes.map(x => `${x.a.faltan} de «${x.t.titulo}»`).join('; ') : `Nada. Los ${kpi.necesarios} están cubiertos.`;
    const aLiberar = titulos.filter(x => x.a.liberar);
    const enEspera = titulos.filter(x => x.a.exceso && !x.a.liberar);
    r.cancelar = aLiberar.length
      ? aLiberar.map(x => `${x.a.accion.replace(/\.$/, '')} · «${x.t.titulo}»`).join('; ')
      : enEspera.length ? 'Nada todavía: mantener las reservas hasta confirmar las compras extra.' : 'Nada.';
    r.duplicado = kpi.duplicados ? titulos.filter(x => x.a.exceso).map(x => `«${x.t.titulo}»: ${x.a.exceso} de más`).join('; ') : 'Nada.';
    r.proveedores = Object.entries(porProv).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${provNombre(p)} ${n}`).join(' · ') || 'Sin ejemplares cargados.';
    const reclamos = [];
    for (const e of activos.filter(x => x.conflicto && tit(x.tituloId))) reclamos.push(`${provNombre(e.prov)}: aclarar el pedido`);
    for (const e of sinDespacho) reclamos.push(`${provNombre(e.prov)}: despacho`);
    for (const p of Object.keys(contar(reservasSinFecha, e => e.prov))) reclamos.push(`${provNombre(p)}: ${p === 'celesa' ? 'confirmar expedición' : 'fecha de servicio'}`);
    for (const e of reemb) reclamos.push(`${provNombre(e.prov)}: reembolso`);
    r.reclamar = [...new Set(reclamos)].join(' · ') || 'Nada pendiente.';
    const responsables = probl.map(x => `«${x.t.titulo}»: ${(USUARIOS.find(u => u.id === x.t.responsable) || {}).nombre || 'sin responsable'}`);
    r.quien = responsables.join(' · ') || 'Sin asuntos abiertos.';
    r.recibidos = `${kpi.enUy} de ${kpi.necesarios} en Uruguay · ${kpi.entregados} entregados a UTU.`;
    if (kpi.sinCobertura) r.cumplir = `Todavía no: faltan ${kpi.sinCobertura}.`;
    else if (kpi.entregados >= kpi.necesarios) r.cumplir = 'Sí: todo entregado.';
    else if (kpi.enUy >= kpi.necesarios) r.cumplir = 'Sí: está todo en Uruguay, falta entregar.';
    else r.cumplir = `Cubierto, falta que llegue: ${kpi.necesarios - kpi.enUy} en camino o por expedir${kpi.dias !== null ? `, quedan ${kpi.dias} días` : ''}.`;

    return { titulos, kpi, alertas, respuestas: r };
  }

  // ── Cambios. Todos reciben el documento, lo modifican y devuelven una descripción.
  const nuevoId = pref => `${pref}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  function marcaEstado(e, estado, quien, cuando, nota) {
    e.estado = estado;
    e.hist = e.hist || [];
    e.hist.push({ estado, quien, cuando, nota: nota || '' });
  }

  /** Lleva a `n` los ejemplares vigentes de un proveedor en un título. */
  function fijarCantidad(doc, tituloId, prov, n, quien, cuando, ids = []) {
    const vig = doc.ejemplares.filter(e => e.tituloId === tituloId && e.prov === prov && activo(e));
    if (vig.length > n) {
      // Se quitan primero los que están menos avanzados y los últimos cargados.
      const peso = e => ESTADOS.findIndex(s => s.id === e.estado);
      const quitar = [...vig].sort((a, b) => peso(a) - peso(b) || (b.creado || '').localeCompare(a.creado || '')).slice(0, vig.length - n);
      const ids = new Set(quitar.map(e => e.id));
      doc.ejemplares = doc.ejemplares.filter(e => !ids.has(e.id));
    } else {
      const ref = doc.ejemplares.find(e => e.tituloId === tituloId && e.prov === prov && e.pedidoId);
      for (let i = vig.length; i < n; i++) {
        const e = { id: ids[i] || nuevoId('e'), tituloId, prov, pedidoId: ref ? ref.pedidoId : null, estado: '', fechaServicio: '', conflicto: '', nota: '', creado: cuando, hist: [] };
        marcaEstado(e, estadoInicial(prov), quien, cuando, 'Alta');
        doc.ejemplares.push(e);
      }
    }
  }

  function validarDoc(doc) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return 'doc_invalido';
    if (!doc.meta || typeof doc.meta !== 'object') return 'meta_invalida';
    for (const k of ['titulos', 'ejemplares', 'pedidos', 'tareas']) if (!Array.isArray(doc[k])) return `${k}_invalido`;
    if (doc.titulos.length > 300 || doc.ejemplares.length > 3000) return 'demasiados_datos';
    for (const t of doc.titulos) if (!t || typeof t.id !== 'string' || typeof t.titulo !== 'string') return 'titulo_invalido';
    for (const e of doc.ejemplares) if (!e || typeof e.id !== 'string' || typeof e.tituloId !== 'string' || !ESTADO_TXT[e.estado]) return 'ejemplar_invalido';
    return '';
  }

  return {
    USUARIOS, ESTADOS, ESTADO_TXT, PROVEEDORES, PROV, PRINCIPALES, INACTIVOS, FIRMES, EN_URUGUAY,
    provNombre, estadoInicial, activo, plural, firmaTitulo, analizarTitulo, analizar, diasRestantes,
    nuevoId, marcaEstado, fijarCantidad, validarDoc,
  };
}

export const LOGICA = crearLogica();

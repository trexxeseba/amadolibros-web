/**
 * functions/_shared/utu-semilla.js
 *
 * Datos iniciales de la compra directa 206/2026 (OC-CD-2026-0313, UTU), tal
 * como los verificó el equipo el 17/12/2026 en la orden de compra, las cuentas
 * de Celesa y Arnoia y los correos. Se cargan una sola vez, la primera vez que
 * se abre /panel/utu; de ahí en más manda lo que esté guardado en D1.
 */

export const UTU_313_ID = 'oc-cd-2026-0313';
const CARGA = '2026-12-17T12:00:00.000Z';
const QUIEN = 'Carga inicial';

const TITULOS = [
  // n, título, ISBN, Celesa (pedido), Arnoia, propio, venta UYU por los dos ejemplares
  [1, 'Aerodinámica y actuaciones del avión, 14.ª ed.', '9788413660929', [['celesa', 'p-celesa-b', 2]], 5080],
  [2, 'Sistemas de vuelo automático', '9788428373319', [['celesa', 'p-celesa-b', 2]], 2960],
  [3, 'Módulo 11. Sistemas eléctricos y de aviónica', '9788413664774', [['celesa', 'p-celesa-a', 2]], 6860],
  [4, 'Métodos de cálculo de fatiga para ingeniería. Metales', '9788428335188', [['celesa', 'p-celesa-b', 2]], 5000],
  [5, 'Desarrollo y fabricación de aeroestructuras', '9788428329484', [['celesa', 'p-celesa-b', 2]], 5660],
  [6, 'Conocimientos del avión, 7.ª ed.', '9788428341769', [['celesa', 'p-celesa-b', 2]], 11560],
  [7, 'Introducción a la aerodinámica potencial', '9788497329941', [['celesa', 'p-celesa-a', 1], ['propio', 'p-propio', 1]], 3800],
  [8, 'Motores de reacción, 9.ª ed.', '9788428328258', [['celesa', 'p-celesa-b', 1], ['propio', 'p-propio', 1]], 7400],
  [9, 'Sistemas eléctricos y electrónicos de las aeronaves', '9788428329286', [['celesa', 'p-celesa-a', 2]], 7100],
  [10, 'Análisis de fallos en sistemas aeronáuticos', '9788428337144', [['arnoia', 'p-arnoia', 2], ['casadellibro', 'p-casa', 1]], 4360],
  [11, 'Comunicación y sistemas de información de las aeronaves', '9788428338721', [['arnoia', 'p-arnoia', 2], ['pilots', 'p-pilots', 2]], 3720],
];

const ESTADO_INICIAL = { celesa: 'reservado', arnoia: 'reservado', propio: 'separado', casadellibro: 'pagado', pilots: 'despachado' };
const NOTA_INICIAL = {
  celesa: 'En «Lista de libros pendientes y reservados no confirmados».',
  arnoia: 'Reserva con fecha de servicio futura, sin albarán ni transporte.',
  propio: 'Separado físicamente en Uruguay.',
  casadellibro: 'Compra confirmada. Despacho pendiente de verificar.',
  pilots: 'Aviso de envío a las 11:15 del 17/12, después de pedir la cancelación.',
};
const CONFLICTO_PILOTS = 'Pedimos cancelar el pedido completo (11:07) y avisaron que lo enviaron (11:15). Sin respuesta después. Confirmar cuántos despacharon, si aceptan la cancelación y el reembolso. Cobro en OCA: USD 69,99.';

const RESPONSABLE = { 10: 'gaby', 11: 'gaby' };
const NOTA_TITULO = {
  10: 'Necesitamos 2. Arnoia 2 + Casa del Libro 1 = 3. Si Casa del Libro entrega 1: mantener 1 en Arnoia y liberar 1. Si cancela: mantener 2. Mientras no confirme despacho: mantener 2.',
  11: 'Necesitamos 2. Arnoia 2 + Pilots Center 2 = 4. Reciben 0 de Pilots: mantener 2 en Arnoia. Reciben 1: mantener 1 y liberar 1. Reciben 2: liberar 2. Mientras no haya certeza, mantener las 2 reservas.',
  7: 'Se completa con 1 ejemplar de stock propio. VERIFICAR EN CELESA: la planilla de reservas del 14/12 muestra 2 ejemplares, no 1. Con el propio serían 3. Si siguen 2, bajar a 1 antes de confirmar la expedición.',
  8: 'Se completa con 1 ejemplar de stock propio. VERIFICAR EN CELESA: la planilla de reservas del 14/12 muestra 2 ejemplares, no 1. Con el propio serían 3. Si siguen 2, bajar a 1 antes de confirmar la expedición.',
};
const ALTERNATIVA = {
  11: 'Paraninfo, 26,60 €, envío gratis en península. Reconfirmar disponibilidad antes de comprar.',
};

const PEDIDOS = [
  { id: 'p-celesa-a', prov: 'celesa', codigo: '49098372', fecha: '2026-12-08', importeEUR: null, estado: 'Reservado sin confirmar expedición',
    detalle: 'Introducción a la aerodinámica potencial 1 · Módulo 11 2 · Sistemas eléctricos y electrónicos 2 = 5 ejemplares. OJO: la planilla de reservas que mandó Celesa el 14/12 muestra 2 de Introducción, no 1.',
    enlace: 'https://www.celesa.com/html/lib/consultas/pendientes/listaPendientes.php' },
  { id: 'p-celesa-b', prov: 'celesa', codigo: '49153911', fecha: '2026-12-08', importeEUR: null, estado: 'Reservado sin confirmar expedición',
    detalle: 'Aerodinámica y actuaciones 2 · Conocimientos del avión 2 · Aeroestructuras 2 · Cálculo de fatiga 2 · Motores de reacción 1 · Vuelo automático 2 = 11 ejemplares. OJO: la planilla de reservas que mandó Celesa el 14/12 muestra 2 de Motores de reacción, no 1. Importe de las reservas de UTU al 14/12: 637,35 € con 18 ejemplares; con 16 quedan 573,21 €.',
    enlace: 'https://www.celesa.com/html/lib/consultas/pendientes/listaPendientes.php' },
  { id: 'p-arnoia', prov: 'arnoia', codigo: '35650669', fecha: '2026-12-10', importeEUR: 90.85, estado: 'Reservado con fecha de servicio futura',
    detalle: 'Comunicación y sistemas de información 2 (40,38 €) · Análisis de fallos 2 (50,47 €). Sin albarán ni transporte. Fecha de expedición por confirmar. Los 14 duplicados viejos ya no figuran: no son cancelaciones pendientes.',
    enlace: 'https://www.arnoia.com/es/perfil/reservados',
    enlaces: [['Reservados', 'https://www.arnoia.com/es/perfil/reservados'], ['Pendientes', 'https://www.arnoia.com/es/perfil/pendientes'], ['Pedidos', 'https://www.arnoia.com/es/perfil/pedidos']] },
  { id: 'p-casa', prov: 'casadellibro', codigo: '81393j2i86', fecha: '2026-12-17', importeEUR: 33.25, compra: true, estado: 'Compra confirmada · despacho por verificar',
    detalle: 'Análisis de fallos ×1. 35,00 € − 1,75 € de descuento, envío interno gratis. Pagado con PayPal. Va a Las Rozas, Madrid (Suite 91622): después hay que traerlo a Uruguay. Sin aviso de envío al 17/12.' },
  { id: 'p-pilots', prov: 'pilots', codigo: '42719', fecha: '2026-12-17', importeEUR: 62.90, compra: true, estado: 'En conflicto',
    detalle: 'Comunicación y sistemas de información ×2 a 28 € = 56 € + 6,90 € de transporte interno. Pagado con tarjeta OCA (USD 69,99). Va a la dirección de Las Rozas, Madrid: después hay que traerlo a Uruguay.',
    seguimiento: { transportista: 'MRW', referencia: '02701F103242', url: 'http://www.mrw.es/seguimiento_envios/MRW_historico_nacional.asp?enviament=02701F103242' },
    cronologia: [
      ['05:39', 'Encarni avisa que tiene 1 unidad y consigue la segunda para la semana siguiente.'],
      ['08:51', 'Sebastián pregunta qué tan seguro es el plazo.'],
      ['09:21', 'Pilots Center informa que el pedido está en tránsito.'],
      ['11:07', 'Sebastián pide cancelar el pedido completo y el reembolso total.'],
      ['11:15', 'Pilots Center notifica que el pedido fue enviado.'],
    ],
    pendientes: ['Cuántos ejemplares despacharon', 'Si aceptaron la cancelación', 'Reembolso parcial o total', 'Entrega efectiva', 'Cuántas reservas conservar en Arnoia'] },
  { id: 'p-propio', prov: 'propio', codigo: 'Stock propio', fecha: '', importeEUR: null, estado: 'Separados en Uruguay',
    detalle: 'Introducción a la aerodinámica potencial 1 · Motores de reacción 1.' },
  { id: 'p-buscalibre', prov: 'buscalibre', codigo: 'Sin compras', fecha: '', importeEUR: null, estado: 'Proveedor alternativo',
    detalle: 'Estaba en el plan inicial. No hay compra ni reserva confirmada de estos títulos. Queda como alternativa.' },
];

const TAREAS = [
  ['Verificar en Celesa cuántos hay reservados de Introducción a la aerodinámica potencial y de Motores de reacción (la planilla del 14/12 dice 2 de cada uno)', 'gaby'],
  ['Confirmar qué despachó Pilots Center (borrador de respuesta listo en Gmail de Seba)', 'gaby'],
  ['Confirmar si Casa del Libro despachó su ejemplar', 'gaby'],
  ['Resolver cuántos ejemplares conservar en Arnoia', 'seba'],
  ['Averiguar la fecha de servicio de Arnoia', 'gaby'],
  ['Confirmar la expedición de los 16 de Celesa', 'seba'],
  ['Confirmar con UTU fechas y horarios de recepción', 'lola'],
  ['Controlar llegada a España, transporte y recepción en Uruguay', 'lola'],
  ['Verificar físicamente los 22 ejemplares', 'lola'],
  ['Entregar y obtener la documentación firmada', 'lola'],
  ['Mandar a UTU la factura de la orden 313 con fecha de diciembre (la pidieron el 17/12)', 'seba'],
  ['Facturar y controlar el cobro', 'seba'],
];

export function semillaUtu313() {
  const titulos = [];
  const ejemplares = [];
  let ne = 0;
  for (const [n, titulo, isbn, fuentes, venta] of TITULOS) {
    const id = `t${n}`;
    titulos.push({
      id, n, titulo, isbn, necesarios: 2, ventaUYU: venta,
      responsable: RESPONSABLE[n] || '', nota: NOTA_TITULO[n] || '', alternativa: ALTERNATIVA[n] || '',
      checks: {}, comentarios: [], adjuntos: [],
    });
    for (const [prov, pedidoId, cant] of fuentes) {
      for (let i = 0; i < cant; i++) {
        ne += 1;
        const estado = ESTADO_INICIAL[prov];
        ejemplares.push({
          id: `e${ne}`, tituloId: id, prov, pedidoId, estado,
          fechaServicio: '', conflicto: prov === 'pilots' ? CONFLICTO_PILOTS : '',
          nota: NOTA_INICIAL[prov] || '', creado: CARGA,
          hist: [{ estado, quien: QUIEN, cuando: CARGA, nota: NOTA_INICIAL[prov] || '' }],
        });
      }
    }
  }
  return {
    schema: 1,
    meta: {
      nombre: 'UTU · Compra directa 206/2026',
      organismo: 'DGETP – UTU',
      compra: '206/2026',
      ordenCompra: 'OC-CD-2026-0313',
      fecha: '2026-12-16',
      importeUYU: 63500,
      plazo: '30 días corridos',
      fechaLimite: '2027-01-15',
      pago: 'Crédito 45 días hábiles',
      impuestos: 'IVA exento',
      lugar: 'Instituto de Adiestramiento Aeronáutico',
      direccion: 'Camino Melilla s/n, Montevideo',
      nota: 'Se consultó a UTU por entregar después del receso de verano: pasaron el contacto de la inspectora para coordinar. No hay prórroga escrita confirmada. No comprar más libros por ahora.',
      actualizado: '2026-12-17',
    },
    titulos,
    ejemplares,
    pedidos: PEDIDOS.map(p => ({ nota: '', ...p, cronologia: (p.cronologia || []).map(([hora, texto]) => ({ hora, texto })) })),
    tareas: TAREAS.map(([texto, responsable], i) => ({ id: `k${i + 1}`, texto, responsable, hecha: null })),
    economia: {
      estimacionUYU: 40641,
      estimacionNota: 'Plan anterior de proveedores, con flete. No es el costo definitivo.',
      tipoCambio: null,
      faltan: [
        'Facturación definitiva de Celesa',
        'Facturación definitiva de Arnoia',
        'Transporte internacional',
        'Costo de los 2 ejemplares propios',
        'Devoluciones y reembolsos',
        'Gastos locales',
        'Tipo de cambio real',
      ],
    },
  };
}

/** Una adjudicación nueva, vacía, para reutilizar la herramienta. */
export function adjudicacionVacia({ nombre, organismo = '', ordenCompra = '', fechaLimite = '', importeUYU = null } = {}) {
  return {
    schema: 1,
    meta: { nombre: nombre || 'Nueva adjudicación', organismo, compra: '', ordenCompra, fecha: '', importeUYU, plazo: '', fechaLimite, pago: '', impuestos: '', lugar: '', direccion: '', nota: '' },
    titulos: [], ejemplares: [], pedidos: [], tareas: [],
    economia: { estimacionUYU: null, estimacionNota: '', tipoCambio: null, faltan: [] },
  };
}

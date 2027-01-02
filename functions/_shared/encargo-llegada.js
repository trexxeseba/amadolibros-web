// Fecha estimada en que la librería recibe un libro por encargo (Seba, 02/01/2027): una fecha se entiende mejor que «unos 18 días».
// Es una estimación a partir del plazo publicado; la fecha firme se confirma por WhatsApp antes de reservar.
const ZONA = 'America/Montevideo';
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/** {iso:'2027-01-20', texto:'miércoles 20 de enero'} o null si no hay plazo. Sábado y domingo pasan al lunes. */
export function llegadaEstimada(plazoDias, now = Date.now()) {
    const dias = Math.round(Number(plazoDias));
    if (!(dias > 0) || dias > 120) return null;
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
    const d = new Date(`${hoy}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dias);
    if (d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 2);
    if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
    return { iso: d.toISOString().slice(0, 10), texto: `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}` };
}

/** «Si lo encargás hoy, lo recibimos cerca del miércoles 20 de enero (unos 18 días)», o '' si no hay plazo. */
export function fraseLlegada(plazoDias, now = Date.now()) {
    const llegada = llegadaEstimada(plazoDias, now);
    return llegada ? `Si lo encargás hoy, lo recibimos cerca del ${llegada.texto} (unos ${Math.round(Number(plazoDias))} días)` : '';
}

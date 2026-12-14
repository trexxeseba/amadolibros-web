/** Plazo prometido al cliente (ver shared/book-request-copy.js), en hora de Montevideo (UTC-3). */
const OFFSET = 3 * 3600000;
const HOUR = 3600000;

export function responseDeadline(createdAt) {
  const created = new Date(createdAt);
  const day = new Date(created.getTime() - OFFSET).getUTCDay();
  const hours = day === 5 || day === 6 || day === 0 ? 72 : 24;
  return new Date(created.getTime() + hours * HOUR);
}

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const localDay = date => Math.floor((date.getTime() - OFFSET) / (24 * HOUR));

export function deadlineLabel(createdAt, now = new Date()) {
  const deadline = responseDeadline(createdAt);
  const local = new Date(deadline.getTime() - OFFSET);
  const time = local.toISOString().slice(11, 16);
  if (deadline.getTime() <= now.getTime()) {
    const days = localDay(now) - localDay(deadline);
    const when = days === 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`;
    return { overdue: true, text: `Vencida desde ${when}` };
  }
  const left = localDay(deadline) - localDay(now);
  const when = left === 0 ? 'hoy' : left === 1 ? 'mañana' : `el ${DAYS[local.getUTCDay()]}`;
  return { overdue: false, text: `Vence ${when} a las ${time}` };
}

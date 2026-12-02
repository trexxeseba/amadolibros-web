// Vigía de las tareas de Claude en la PC que no tienen vigía propio: Poda de anuncios por la consola y
// Difusión diaria (2/12/2026). Lee latidos/<tarea>-fin.json del repo privado y avisa con alarma.mjs.
// El repo es público: el log dice "ok", "sin latido" o "bloqueada", nada más.
import { enviarAlarma } from '../precio-ganador/src/alarma.mjs';

const REPO = 'trexxeseba/amadolibros-privado', RAMA = 'estado/diagnostico';
export const TAREAS = [
  { clave: 'difusion', nombre: 'Difusión diaria', desde: 11, como: 'abrir en la app de Claude, Programadas, "Difusión diaria Amado Libros", tocar "Ejecutar ahora" y aprobar con "Permitir siempre" lo que pida' },
  { clave: 'poda', nombre: 'Poda de anuncios por la consola', desde: 14, como: 'abrir en la app de Claude, Programadas, "Poda de anuncios por la consola", tocar "Ejecutar ahora" y aprobar con "Permitir siempre" lo que pida' },
];

const hoyUY = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Montevideo' });
const horaUY = (d = new Date()) => Number(d.toLocaleString('en-US', { timeZone: 'America/Montevideo', hour: 'numeric', hour12: false })) % 24;

// Qué pasa con una tarea (función pura). latido = contenido de latidos/<clave>-fin.json o null.
export function revisar(tarea, latido, ahora = new Date()) {
  if (horaUY(ahora) < tarea.desde) return { estado: 'temprano' };
  if (!latido?.fecha || hoyUY(new Date(latido.fecha)) !== hoyUY(ahora)) return { estado: 'sin_latido' };
  if (String(latido.estado ?? 'ok') === 'bloqueada') return { estado: 'bloqueada', motivo: latido.motivo ?? latido.nota ?? null };
  return { estado: 'ok' };
}

async function leerLatido(clave) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/latidos/${clave}-fin.json?ref=${encodeURIComponent(RAMA)}`, {
    headers: { Authorization: `Bearer ${process.env.ESTADO_TOKEN}`, Accept: 'application/vnd.github.raw', 'User-Agent': 'vigia-tareas-pc' }, signal: AbortSignal.timeout(20000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`github_http_${r.status}`);
  return JSON.parse(await r.text());
}

async function main() {
  let problemas = 0;
  for (const t of TAREAS) {
    const v = revisar(t, await leerLatido(t.clave));
    console.log(`${t.clave}: ${v.estado}`);
    if (v.estado === 'sin_latido') {
      problemas++;
      console.log(await enviarAlarma({ asunto: `la tarea ${t.nombre} no terminó hoy`, texto: `La tarea de Claude "${t.nombre}" no terminó hoy. Causa habitual: la PC estaba apagada o suspendida, la app de Claude cerrada, o la corrida quedó esperando un permiso y la app la cortó. Para destrabarla: ${t.como}.` }));
    } else if (v.estado === 'bloqueada') {
      problemas++;
      console.log(await enviarAlarma({ asunto: `la tarea ${t.nombre} terminó bloqueada`, texto: `La tarea de Claude "${t.nombre}" terminó hoy pero bloqueada${v.motivo ? `: ${v.motivo}` : ''}. Causa habitual: Mercado Libre pidió iniciar sesión o una verificación en Chrome. Para destrabarla: entrar a Mercado Libre en Chrome con la cuenta de Amado Libros y después ${t.como}.` }));
    }
  }
  console.log(problemas ? `${problemas} con problema` : 'todo en orden');
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('vigía:', e?.message); process.exit(1); });

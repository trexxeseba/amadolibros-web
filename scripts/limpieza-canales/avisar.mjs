// Manda por mail el resultado de la limpieza de canales. Uso: node scripts/limpieza-canales/avisar.mjs <resumen.json> <estado> <url-de-la-corrida>
// El destino sale de la variable PRECIO_GANADOR_EMAIL_TO (en el workflow viene de la variable del repositorio LIMPIEZA_EMAIL_TO).
import fs from 'node:fs/promises';
import { sendMail } from '../vintage-cloud/aviso.mjs';

export function armarTexto(resumen, estado, runUrl) {
  const n = (x) => Number(x ?? 0).toLocaleString('es-UY');
  const cuerpo = {
    aplicado: `Se sacaron de Biblio ${n(resumen.bajas)} libros que ya no tienen stock en Mercado Libre.`,
    informe: `Modo informe: hay ${n(resumen.bajas)} libros para sacar de Biblio, pero no se subió nada.`,
    base: 'Primera corrida: se guardó la base de lo que hay en Biblio. No se sacó nada. Desde la próxima, cada 3 días se sacan los agotados.',
    sin_bajas: 'No hay libros para sacar de Biblio: todo lo que está publicado sigue con stock.',
    frenado: `Se frenó por seguridad: salían ${n(resumen.bajas)} libros de golpe (tope ${n(resumen.tope_de_bajas)}). No se tocó nada en Biblio. Hay que revisar si es correcto.`,
    error: 'La limpieza falló y no se tocó nada en Biblio. Se reintenta sola en la próxima corrida.',
  }[estado] ?? estado;
  return [
    '**APP: AMADO LIBROS (GITHUB ACTIONS) - PROYECTO: LIMPIEZA DE CANALES - COMETIDO: SACAR DE BIBLIO LO QUE SE AGOTÓ EN MERCADO LIBRE**',
    '',
    cuerpo,
    '',
    `Libros en el catálogo: ${n(resumen.fichas_en_catalogo)}. Biblio debería tener hoy: ${n(resumen.biblio_deberia_tener)}.`,
    'Todocolección todavía no está conectada a esta limpieza.',
    runUrl ? `Detalle de la corrida: ${runUrl}` : '',
    '',
    'Para desactivarlo o cambiarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, "Limpieza de canales", menú de los tres puntos > Disable workflow. La frecuencia se cambia en la línea "cron" de .github/workflows/limpieza-canales.yml.',
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , resumenPath, estado, runUrl] = process.argv;
  let resumen = {};
  try { resumen = JSON.parse(await fs.readFile(resumenPath, 'utf8')); } catch { /* sin resumen: corrida con error */ }
  console.log('mail:', await sendMail({ asunto: `limpieza de Biblio (${estado})`, texto: armarTexto(resumen, estado, runUrl), prefijo: 'Amado Libros' }));
}

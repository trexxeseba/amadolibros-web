// Manda por mail el resultado de la limpieza de canales. Uso: node scripts/limpieza-canales/avisar.mjs <resumen.json> <estado> <url-de-la-corrida>
// El destino sale de la variable PRECIO_GANADOR_EMAIL_TO (en el workflow viene de la variable del repositorio LIMPIEZA_EMAIL_TO).
import fs from 'node:fs/promises';
import { sendMail } from '../vintage-cloud/aviso.mjs';

export function textoTC(tc = {}) {
  const n = (x) => Number(x ?? 0).toLocaleString('es-UY');
  const r = tc.resumen ?? {};
  if (tc.codigo === '3') return `Todocolección: se frenó por seguridad (salían ${n(r.bajas)} lotes de golpe). No se tocó nada.`;
  if (tc.codigo !== '0') return 'Todocolección: el cálculo falló y no se tocó nada.';
  if (tc.fallo === 'true') return `Todocolección: había ${n(r.bajas)} lotes para retirar, pero la subida por FTP falló. Se reintenta en la próxima corrida.`;
  if (tc.subido === 'sin_clave') return `Todocolección: hay ${n(r.bajas)} lotes agotados para retirar, pero falta cargar la clave de FTP en GitHub (TC_FTP_PASSWORD). No se tocó nada.`;
  if (tc.subido === 'si') return `Todocolección: se mandaron a retirar ${n(r.bajas)} lotes agotados. Todocolección los procesa en su cola en unas horas.`;
  if (tc.subido === 'nada') return 'Todocolección: no hay lotes para retirar.';
  return `Todocolección (modo informe): hay ${n(r.bajas)} lotes para retirar, no se subió nada.`;
}

export function armarTexto(resumen, estado, runUrl, tc) {
  const n = (x) => Number(x ?? 0).toLocaleString('es-UY');
  const cuerpo = {
    aplicado: `Se sacaron de Biblio ${n(resumen.bajas)} libros que ya no tienen stock en Mercado Libre.`,
    informe: `Modo informe: hay ${n(resumen.bajas)} libros para sacar de Biblio, pero no se subió nada.`,
    base: 'Primera corrida: se guardó la base de lo que hay en Biblio. No se sacó nada. Desde la próxima, cada 3 días se sacan los agotados.',
    sin_bajas: 'No hay libros para sacar de Biblio: todo lo que está publicado sigue con stock.',
    frenado: `Se frenó por seguridad: salían ${n(resumen.bajas)} libros de golpe (tope ${n(resumen.tope_de_bajas)}). No se tocó nada en Biblio. Hay que revisar si es correcto.`,
    error: 'La limpieza falló y no se tocó nada en Biblio. Se reintenta sola en la próxima corrida.',
    sin_clave: `Biblio: hay ${n(resumen.bajas)} libros agotados para sacar, pero faltan las claves de FTP de Biblio en GitHub (BIBLIO_FTP_USERNAME y BIBLIO_FTP_PASSWORD). No se tocó nada en Biblio.`,
    error_ftp: `Biblio: había ${n(resumen.bajas)} libros para sacar, pero la subida por FTP falló. No se tocó nada; se reintenta en la próxima corrida.`,
  }[estado] ?? estado;
  return [
    '**APP: AMADO LIBROS (GITHUB ACTIONS) - PROYECTO: LIMPIEZA DE CANALES - COMETIDO: SACAR DE BIBLIO Y DE TODOCOLECCIÓN LO QUE SE AGOTÓ EN MERCADO LIBRE**',
    '',
    cuerpo,
    '',
    `Libros en el catálogo: ${n(resumen.fichas_en_catalogo)}. Biblio debería tener hoy: ${n(resumen.biblio_deberia_tener)}.`,
    textoTC(tc),
    runUrl ? `Detalle de la corrida: ${runUrl}` : '',
    '',
    'Para desactivarlo o cambiarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, "Limpieza de canales", menú de los tres puntos > Disable workflow. La frecuencia se cambia en la línea "cron" de .github/workflows/limpieza-canales.yml.',
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , resumenPath, estado, runUrl] = process.argv;
  let resumen = {};
  try { resumen = JSON.parse(await fs.readFile(resumenPath, 'utf8')); } catch { /* sin resumen: corrida con error */ }
  let resumenTC = {};
  try { resumenTC = JSON.parse(await fs.readFile(resumenPath.replace(/resumen\.json$/, 'resumen-tc.json'), 'utf8')); } catch { /* sin resumen de TC */ }
  const tc = { codigo: process.env.CODIGO_TC ?? '', subido: process.env.SUBIDO_TC ?? '', fallo: process.env.FALLO_TC ?? '', resumen: resumenTC };
  console.log('mail:', await sendMail({ asunto: `limpieza de Biblio y Todocolección (${estado})`, texto: armarTexto(resumen, estado, runUrl, tc), prefijo: 'Amado Libros' }));
}

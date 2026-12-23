// Club Amado — textos compartidos entre la web, el panel y los correos.
import { WHATSAPP_NUMBER } from '../../shared/whatsapp-messages.js';

/** 099 841 325, como se escribe en los correos y firmas. */
export const WHATSAPP_DISPLAY = `0${WHATSAPP_NUMBER.slice(3, 5)} ${WHATSAPP_NUMBER.slice(5, 8)} ${WHATSAPP_NUMBER.slice(8)}`;

/** Mensaje que Gaby copia y manda por WhatsApp con el enlace personal. */
export function mensajeWhatsappDescuento({ libro, monto, paga, saldo }) {
  const titulo = libro ? `«${libro}»` : 'Tu libro';
  return `¡Listo! Usamos ${monto} de tus amaditos. ${titulo} te queda en $${paga.toLocaleString('es-UY')}.\n\n${saldo > 0 ? `Te quedan ${saldo} amaditos para tu próxima compra. ` : ''}¡Gracias!`;
}

export function mensajeWhatsappEnlace({ nombre, url, saldo }) {
  const saludo = nombre ? `Hola ${nombre.split(' ')[0]}, ¿cómo estás?` : 'Hola, ¿cómo estás?';
  return [
    saludo,
    '',
    `Ya sos parte de Club Amado y tenés ${saldo} amaditos, que valen $${saldo} de descuento en tus próximos libros.`,
    '',
    'Los usás como te quede más cómodo:',
    '',
    '1. Por acá: cuando elijas tu próximo libro, decinos «quiero usar mis amaditos» y te los descontamos.',
    '',
    '2. Desde tu cuenta: en este enlace personal ves cuántos tenés y cuándo vencen, y los usás vos mismo al comprar en la web. Vale por 7 días:',
    url,
    '',
    'Cada compra, por acá o en la web, te suma más. A las órdenes.',
  ].join('\n');
}

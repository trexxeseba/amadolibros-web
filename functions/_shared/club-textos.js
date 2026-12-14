// Club Amado — textos compartidos entre la web, el panel y los correos.
import { WHATSAPP_NUMBER } from '../../shared/whatsapp-messages.js';

/** 099 841 325, como se escribe en los correos y firmas. */
export const WHATSAPP_DISPLAY = `0${WHATSAPP_NUMBER.slice(3, 5)} ${WHATSAPP_NUMBER.slice(5, 8)} ${WHATSAPP_NUMBER.slice(8)}`;

/** Mensaje que Gaby copia y manda por WhatsApp con el enlace personal. */
export function mensajeWhatsappEnlace({ nombre, url, saldo }) {
  const saludo = nombre ? `Hola ${nombre.split(' ')[0]}, ¿cómo estás?` : 'Hola, ¿cómo estás?';
  return [
    saludo,
    '',
    `Te cuento que ya sos parte de Club Amado: cada compra te suma amaditos para usar en la próxima (1 amadito = $1). Hoy tenés ${saldo} amaditos.`,
    '',
    'Con este enlace entrás a tu cuenta y ves tu saldo y cuándo vence:',
    url,
    '',
    'El enlace es personal y vale por 7 días. A las órdenes.',
  ].join('\n');
}

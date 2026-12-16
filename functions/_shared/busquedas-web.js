/** Piezas que comparten la página /panel/busquedas y el aviso diario por correo. */
import { whatsappDigits } from '../api/_book_request_email.js';

/** Los pedidos anteriores a este día se atendieron por WhatsApp sin marcar estado. */
export const DESDE = '2026-12-14T00:00:00.000Z';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export const SELECT_REQUESTS = `SELECT r.id, r.public_code, r.request_type, r.query, r.author_isbn, r.format, r.language,
    r.budget_uyu, r.details, r.status, r.created_at, c.contact_type, c.contact_value, c.contact_name
  FROM book_requests r LEFT JOIN book_request_contacts c ON c.request_id = r.id`;

export function replyLink(row) {
    const hello = row.contact_name ? `Hola ${row.contact_name}` : 'Hola';
    const message = `${hello}, te escribimos de Amado Libros por tu búsqueda de "${row.query}" (código ${row.public_code}).`;
    if (row.contact_type === 'email') {
        return { label: 'Responder por correo', url: `mailto:${row.contact_value}?subject=${encodeURIComponent(`Tu búsqueda ${row.public_code}`)}&body=${encodeURIComponent(message)}` };
    }
    const digits = row.contact_type === 'whatsapp' ? whatsappDigits(row.contact_value) : null;
    return digits ? { label: 'Responder por WhatsApp', url: `https://wa.me/${digits}?text=${encodeURIComponent(message)}` } : null;
}

function whatsappUrl(row, message) {
    const digits = row.contact_type === 'whatsapp' ? whatsappDigits(row.contact_value) : null;
    if (digits) return { label: 'Avisarle por WhatsApp', url: `https://wa.me/${digits}?text=${encodeURIComponent(message)}` };
    if (row.contact_type === 'email') {
        return { label: 'Avisarle por correo', url: `mailto:${row.contact_value}?subject=${encodeURIComponent(`Tu búsqueda ${row.public_code}`)}&body=${encodeURIComponent(message)}` };
    }
    return null;
}

/** Mensaje de «ya lo tenemos» para un pedido cuyo libro entró en stock. */
export function stockLink(row, book, url) {
    const hello = row.contact_name ? `Hola ${row.contact_name}` : 'Hola';
    return whatsappUrl(row, `${hello}, te escribimos de Amado Libros: ya tenemos "${book.title}", el libro que buscabas (código ${row.public_code}). Lo podés ver y comprar acá: ${url}`);
}

/** Mensaje con la página de opciones encontradas afuera. */
export function optionsLink(row, pageUrl) {
    const hello = row.contact_name ? `Hola ${row.contact_name}` : 'Hola';
    const link = whatsappUrl(row, `${hello}, te escribimos de Amado Libros por tu búsqueda de "${row.query}" (código ${row.public_code}). Te conseguimos estas opciones, con fotos de cada ejemplar: ${pageUrl} Elegí la que te guste y te confirmamos el precio. Sin compromiso.`);
    return link ? { ...link, label: link.label.replace('Avisarle', 'Mandarle las opciones') } : null;
}

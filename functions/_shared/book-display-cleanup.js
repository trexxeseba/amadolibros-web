// Omite marcadores técnicos del proveedor sin inventar una encuadernación.
export function cleanBookFormat(value) {
    const text = String(value ?? '').trim();
    return /^(?:unknown(?: binding)?|desconocid[oa]|no especificad[oa]|n\/a)$/i.test(text) ? '' : text;
}

// "Amado Libros — Gracias por elegirnos. Esperamos que disfrutes…" y
// "¡GRACIAS POR ELEGIRNOS!": desde donde empieza esa oración hasta el final
// del texto. Si después del saludo el texto sigue, no es una firma.
const STORE_SIGNATURE_RE = /(?:^|(?<=[.!?\n]))[^.!?\n]*gracias por elegirnos[^\n]{0,90}$(?![\s\S]*\S)/im;

export function cleanBookDescription(value) {
    const text = String(value ?? '').trim();
    // Esta plantilla importada es una tabla de atributos, no una sinopsis.
    // Los datos comprobados ya se muestran en la ficha de esta edición.
    if (/^Formato\s+Libro f[ií]sico\b/i.test(text) &&
        /Encuadernaci[oó]n\s+Unknown binding\b/i.test(text) &&
        /Isbn13\s+\d{13}\b/i.test(text)) return '';
    return text.replace(/\b(?:Encuadernaci[oó]n|Binding|Formato)\s*:?\s*Unknown binding\b/gi, '')
        // Firma y separadores de la publicación: saludo de la tienda, no
        // descripción del libro.
        .replace(STORE_SIGNATURE_RE, '')
        .replace(/^[ \t]*[\/*=_~-]{6,}[ \t]*$/gm, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n').trim();
}

// Google admite hasta 5.000 caracteres en la descripción de un producto y hay sinopsis de proveedor más largas.
// El corte vale para los datos estructurados: en la página se ve el texto entero.
export const SCHEMA_DESCRIPTION_MAX = 5000;
export function schemaDescription(value) {
    const text = String(value ?? '').trim();
    if (text.length <= SCHEMA_DESCRIPTION_MAX) return text;
    const cut = text.slice(0, SCHEMA_DESCRIPTION_MAX - 1);
    const end = cut.search(/\s\S*$/);
    return `${(end > 0 ? cut.slice(0, end) : cut).trimEnd()}…`;
}

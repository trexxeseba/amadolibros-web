// AL-WEB: jerarquía de precios y orden de acciones en la ficha individual
// (functions/libro/[[path]].js). Cubre las dos correcciones comerciales:
// 1. Precio web/tarjeta y cuotas primero; transferencia como beneficio secundario.
// 2. Agregar al carrito → WhatsApp → Mercado Libre, con Mercado Libre
//    visualmente subordinado (sin el relleno amarillo dominante que tenía).
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPage } from '../libro/[[path]].js';

function book(overrides = {}) {
    return {
        id: 'MLU1', title: 'Un Libro De Prueba', author: 'Autor De Prueba',
        price: 1200, status: 'active', available_quantity: 3,
        condition: 'new', isbn: '9788499809991', publisher: null,
        pages: null, dimensions: null,
        thumbnail: 'http://http2.mlstatic.com/D_1-I.jpg', pictures: [],
        permalink: 'https://articulo.mercadolibre.com.uy/MLU-1-un-libro',
        ...overrides,
    };
}

function indexOfAll(html, needles) {
    return needles.map(n => html.indexOf(n));
}

// El documento completo trae el <head> antes que el <body> — el meta
// description menciona "Transferencia" como gancho de SEO, y el <style>
// define .btn-wa/.btn-ml antes de que el <body> los use. Las comparaciones
// de orden deben mirar solo el bloque real del <body> donde se renderizan
// los CTA/precio, no el documento entero.
function extractBlock(html, className) {
    const match = html.match(new RegExp(`<div class="${className}">[\\s\\S]*?\\n    </div>`));
    if (!match) throw new Error(`Bloque .${className} no encontrado en el HTML`);
    return match[0];
}

test('1. Precio web/tarjeta aparece primero y transferencia muestra el 12% y el ahorro exacto', () => {
    const html = renderPage(book({ price: 1200 }), 'un-libro-de-prueba', false, '');
    assert.match(html, /Precio web\/tarjeta:<\/span>\s*<strong>\$1\.200 UYU<\/strong>/);
    assert.match(html, /12% menos por transferencia/);
    assert.match(html, /12% menos por transferencia: <strong>\$1\.056 UYU<\/strong>/); // 1200 * 0.88 = 1056
    assert.match(html, /Ahorrás \$144 UYU/);
    const priceBox = extractBlock(html, 'price-box');
    const priceIdx = priceBox.indexOf('Precio web/tarjeta:');
    const transferIdx = priceBox.indexOf('12% menos por transferencia');
    assert.ok(priceIdx > -1 && transferIdx > -1);
    assert.ok(priceIdx < transferIdx, 'el precio web/tarjeta debe aparecer antes que transferencia');
});

test('2. Tarjeta y cuotas quedan visibles antes de transferencia', () => {
    const html = renderPage(book({ price: 1200 }), 'un-libro-de-prueba', false, '');
    assert.match(html, /Hasta 12 cuotas de aprox\. \$100 UYU/); // 1200 / 12 = 100
    const priceBox = extractBlock(html, 'price-box');
    const priceIdx = priceBox.indexOf('Precio web/tarjeta:');
    const installmentIdx = priceBox.indexOf('Hasta 12 cuotas');
    const transferIdx = priceBox.indexOf('12% menos por transferencia');
    assert.ok(priceIdx < installmentIdx, 'tarjeta debe ir antes que las cuotas');
    assert.ok(installmentIdx < transferIdx, 'las cuotas deben ir antes que transferencia');
});

test('3. Precio web/tarjeta usa la jerarquía visual principal y transferencia la secundaria', () => {
    const html = renderPage(book({ price: 1200 }), 'un-libro-de-prueba', false, '');
    assert.match(html, /class="price-transfer"/);
    assert.match(html, /class="price-main"/);
    assert.match(html, /\.price-main strong\{font-size:1\.55rem;font-weight:850/);
    assert.match(html, /\.price-transfer-line\{font-size:\.88rem;font-weight:700/);
    assert.match(html, /\.price-transfer-line strong\{font-size:1rem;font-weight:850/);
    assert.match(html, /12% menos por transferencia/);
});

test('3b. La ficha muestra envío gratis sólo cuando el precio llega al umbral', () => {
    const free = renderPage(book({ price: 1500 }), 'un-libro', false, '');
    const paid = renderPage(book({ price: 1490 }), 'un-libro', false, '');
    assert.match(extractBlock(free, 'price-box'), /Envío gratis/);
    assert.doesNotMatch(extractBlock(paid, 'price-box'), /Envío gratis/);
});

test('4. Orden: Agregar al carrito → WhatsApp → Mercado Libre en el bloque .cta', () => {
    const html = renderPage(book(), 'un-libro-de-prueba', false, '');
    const cta = extractBlock(html, 'cta');
    const cartIdx = cta.indexOf('data-action="add-to-cart"');
    const waIdx = cta.indexOf('btn-wa');
    assert.ok(cartIdx > -1 && waIdx > -1, 'carrito y WhatsApp deben estar en el bloque de compra');
    assert.ok(cartIdx < waIdx, 'Carrito debe aparecer antes que WhatsApp');
    // Mercado Libre va último, con su amarillo y su logo: quien prefiere comprar
    // ahí llega a nuestra publicación en vez de buscar el libro por su cuenta.
    const mlIdx = cta.indexOf('btn-ml-own');
    assert.ok(mlIdx > waIdx, 'Mercado Libre va después de WhatsApp');
    assert.match(html, /\.btn-ml-own\{background:#ffe600;color:#2d3277/, 'con los colores de Mercado Libre');
    assert.match(cta, /src="\/images\/mercadolibre-logo\.webp" alt=""/);
});

test('5. Mercado Libre no usa el estilo visual principal (sin relleno amarillo dominante)', () => {
    const html = renderPage(book(), 'un-libro-de-prueba', false, '');
    // Antes: .btn-ml{background:#ffe600;color:#1e293b} (relleno amarillo sólido,
    // mismo peso que carrito). Ahora: outline claro, fuente más chica.
    assert.doesNotMatch(html, /\.btn-ml\{background:#ffe600/);
    assert.match(html, /\.btn-ml\{background:#fff;color:#7a6a1f;border:1\.5px solid #e8dfa0;\s*font-size:\.82rem;font-weight:600/);
    // Carrito sigue siendo el más fuerte: fondo sólido de alto contraste +
    // ancho completo; WhatsApp pasa a contorno.
    assert.match(html, /\.btn-cart\{background:#b4442a;color:#fff;border:none;font-family:inherit;\s*cursor:pointer;width:100%/);
    assert.match(html, /\.btn-wa\{background:#fff;color:#117a37;border:1\.5px solid #25d366\}/);
});

test('6. El enlace de WhatsApp sigue siendo válido (wa.me + mensaje codificado)', () => {
    const html = renderPage(book({ title: 'Un Libro & Su Título' }), 'un-libro', false, '');
    const match = html.match(/href="https:\/\/wa\.me\/59899841325\?text=([^"]+)"/);
    assert.ok(match, 'la ficha debe incluir un enlace wa.me con mensaje');
    const message = decodeURIComponent(match[1]);
    assert.match(message, /Hola, me interesa este libro que encontré en Amado Libros/);
    assert.match(message, /Motivo: Consulta sobre el libro o la entrega/);
    assert.match(message, /Libro: Un Libro & Su Título/);
    assert.match(message, /Autor: Autor De Prueba/);
    assert.match(message, /Situación: Disponible/);
    assert.match(message, /Página: https:\/\/www\.amadolibros\.com\/libro\/MLU1\/un-libro/);
    assert.doesNotMatch(message, /Vengo desde la web|Referencia:|Código web:/i);
});

test('7. El enlace de Mercado Libre sigue siendo válido (permalink real, escapado)', () => {
    const permalink = 'https://articulo.mercadolibre.com.uy/MLU-999-otro-libro';
    const html = renderPage(book({ permalink }), 'otro-libro', false, '');
    assert.match(html, new RegExp(`href="${permalink.replace(/\//g, '\\/')}"`));
    assert.match(html, /target="_blank" rel="noopener noreferrer">\s*<img class="btn-ml-own-logo"[^>]*>\s*<span class="btn-ml-own-text">Comprar en MercadoLibre/);
});

test('8. Ficha con Mercado Libre: carrito, WhatsApp y el enlace a Mercado Libre están presentes', () => {
    const html = renderPage(book({ permalink: 'https://articulo.mercadolibre.com.uy/MLU-1' }), 'un-libro', false, '');
    assert.match(html, /data-action="add-to-cart"/);
    assert.match(html, /class="btn btn-wa"/);
    // Va como botón dentro de la zona de compra, después del carrito, y abre
    // nuestra publicación: así quien prefiere Mercado Libre nos compra a nosotros.
    const cta = extractBlock(html, 'cta');
    assert.match(cta, /<a class="btn btn-ml-own" data-cta-location="ficha_boton" href="https:\/\/articulo\.mercadolibre\.com\.uy\/MLU-1"/);
    assert.match(cta, /tienda Amado Libros/);
    assert.ok(cta.indexOf('data-action="add-to-cart"') < cta.indexOf('btn-ml-own'));
    assert.equal((html.match(/class="other-channel"/g) || []).length, 1);
});

test('8b. Sin permalink no se muestra el enlace a Mercado Libre', () => {
    const html = renderPage(book({ permalink: '' }), 'un-libro', false, '');
    assert.doesNotMatch(html, /class="other-channel/);
});

test('8c. Publicación de catálogo: queda el aviso chico al pie, sin botón', () => {
    for (const extra of [
        { permalink: 'https://www.mercadolibre.com.uy/un-libro/p/MLU123' },
        { permalink: 'https://articulo.mercadolibre.com.uy/MLU-1', catalog_listing: true },
    ]) {
        const html = renderPage(book(extra), 'un-libro', false, '');
        assert.doesNotMatch(html, /class="btn btn-ml-own"/);
        assert.doesNotMatch(extractBlock(html, 'cta'), /mercadolibre/i);
        assert.match(html, /<p class="other-channel-foot">[^<]*<a data-cta-location="ficha_enlace" href="/);
    }
});

test('9. Ficha sin stock ("por encargo"): no hay precio web/tarjeta ni botón de Mercado Libre, solo WhatsApp/aviso', () => {
    const html = renderPage(book({ status: 'paused', available_quantity: 0 }), 'un-libro', false, 'site-key-fake');
    assert.doesNotMatch(html, /Precio web\/tarjeta/);
    assert.doesNotMatch(html, /class="btn btn-ml"/);
    assert.doesNotMatch(html, /data-action="add-to-cart"/);
    assert.match(html, /class="btn btn-wa"/);
});

test('9b. Moneda no-UYU se informa sin conversión inventada y queda fuera del carrito', () => {
    const html = renderPage(book({ price: 285, currency: 'USD' }), 'producto-en-usd', false, '');
    assert.match(html, /Precio publicado: USD 285/);
    assert.doesNotMatch(html, /"priceCurrency":"USD"/);
    assert.doesNotMatch(html, /"offers":/);
    assert.doesNotMatch(html, /data-action="add-to-cart"/);
    assert.doesNotMatch(html, /Precio web\/tarjeta/);
    assert.match(html, /Consultar precio y forma de pago/);
    assert.match(html, /Comprar en MercadoLibre/);
    // La web no lo cobra: Mercado Libre es la forma de comprarlo y sigue arriba.
    assert.match(extractBlock(html, 'cta'), /class="btn btn-ml"/);
});

test('10. No cambia el cálculo de precio, cuotas ni transferencia (solo texto/orden/estilo)', () => {
    const html = renderPage(book({ price: 999 }), 'un-libro', false, '');
    assert.match(html, /\$999 UYU/); // precio base sin redondeo especial
    assert.match(html, /\$879 UYU/); // 999 * 0.88 = 879.12 -> Math.round = 879 (transferencia)
    assert.match(html, /Ahorrás \$120 UYU/); // ahorro = 999 - 879, consistente con el total final
    assert.match(html, /\$83 UYU/);  // Math.round(999/12) = 83 (cuotas)
});

test('11. Responsive: no hay reglas que oculten o reordenen los CTA por media query (mismo orden en mobile y desktop)', () => {
    const html = renderPage(book(), 'un-libro', false, '');
    // El contenedor .cta es un flex-column simple, sin @media que reordene o
    // esconda btn-ml/btn-wa/btn-cart — el orden del DOM (ya verificado en el
    // test 4) es el que se ve en cualquier ancho de viewport.
    assert.match(html, /\.cta\{display:flex;flex-direction:column;gap:\.75rem;margin-top:1rem\}/);
    assert.doesNotMatch(html, /@media[^{]*\{[^}]*\.btn-(ml|wa|cart)/s);
});

test('12. Ver más muestra sólo atributos bibliográficos disponibles traídos de ML', () => {
    const html = renderPage(book({
        publisher: 'Editorial Sur',
        pages: 312,
        bibliographic: {
            language: 'Español',
            format: 'Tapa blanda',
            edition: '2.ª edición',
            publication_year: '2024',
            genre: 'Novela histórica',
            translator: 'Ana Pérez',
        },
    }), 'un-libro', false, '');

    assert.match(html, /<details class="book-more">/);
    assert.match(html, /<summary>Ver más sobre este libro<\/summary>/);
    assert.match(html, /<dt>Editorial<\/dt><dd>Editorial Sur<\/dd>/);
    assert.match(html, /<dt>Páginas<\/dt><dd>312<\/dd>/);
    assert.match(html, /<dt>Idioma<\/dt><dd>Español<\/dd>/);
    assert.match(html, /<dt>Formato<\/dt><dd>Tapa blanda<\/dd>/);
    assert.match(html, /<dt>Edición<\/dt><dd>2\.ª edición<\/dd>/);
    assert.match(html, /<dt>Año<\/dt><dd>2024<\/dd>/);
    assert.match(html, /<dt>Género<\/dt><dd>Novela histórica<\/dd>/);
    assert.match(html, /<dt>Traductor\/a<\/dt><dd>Ana Pérez<\/dd>/);
    assert.doesNotMatch(html, /<dt>Colección<\/dt>/);
});

test('13. Ver más no aparece cuando ML no aporta ningún detalle útil', () => {
    const html = renderPage(book({
        author: null,
        isbn: null,
        publisher: null,
        pages: null,
        dimensions: null,
        condition: null,
        bibliographic: null,
        available_quantity: 0,
    }), 'un-libro', false, '');
    assert.doesNotMatch(html, /Ver más sobre este libro/);
});

test('14. La descripción real de ML aparece en Ver más, preserva párrafos y se escapa', () => {
    const html = renderPage(book({
        author: null,
        description: 'Primera línea.\n\nSegunda <línea> & detalle.',
    }), 'un-libro', false, '');
    assert.match(html, /<h2>Descripción<\/h2>/);
    assert.match(html, /Primera línea\.\n\nSegunda &lt;línea&gt; &amp; detalle\./);
    assert.match(html, /\.book-description p\{white-space:pre-line/);
    assert.match(html, /"description":"Primera línea\.\\n\\nSegunda \\u003clínea> & detalle\."/);
});

test('10. En celular hay una barra de compra fija que dispara el mismo botón del carrito', () => {
    const html = renderPage(book(), 'un-libro-de-prueba', false, '');
    assert.match(html, /<div class="buy-bar" id="buy-bar" role="region" aria-label="Compra rápida" hidden>/);
    assert.match(html, /<button type="button" class="buy-bar-btn" data-buy-bar>Agregar al carrito<\/button>/);
    assert.match(html, /body\.has-buy-bar \.wa-float\{bottom:/);
    const paused = renderPage(book({ status: 'paused', available_quantity: 0 }), 'un-libro', false, '');
    assert.doesNotMatch(paused, /<div class="buy-bar"/);
});

test('con varias fotos, en computadora las miniaturas van en columna al costado de la tapa', () => {
    const pics = [1, 2, 3].map(i => `https://http2.mlstatic.com/D_NQ_NP_${i}-MLU1-O.jpg`);
    const multi = renderPage(book({ pictures: pics }), 'un-libro', false, '');
    assert.match(multi, /<div class="cover has-thumbs">/);
    assert.match(multi, /@media\(min-width:640px\)\{\s*\.cover\.has-thumbs\{display:flex;/);
    assert.match(multi, /\.cover\.has-thumbs \.thumbs\{order:-1;flex-direction:column;/);
    // Una sola foto: sin columna vacía.
    const single = renderPage(book(), 'un-libro', false, '');
    assert.match(single, /<div class="cover">/);
});

test('la tapa conserva su proporción: el alto se ajusta solo y nunca se estira', () => {
    const html = renderPage(book(), 'un-libro', false, '');
    // Sin height:auto el atributo height="540" fija el alto y la foto sale aplastada.
    assert.match(html, /\.cover-main\{width:100%;height:auto;[^}]*object-fit:contain/);
    assert.match(html, /\.cover-main\{width:auto;height:auto;max-width:100%;max-height:38vh/);
    // Las miniaturas muestran la tapa entera, sin recortarla.
    assert.match(html, /\.thumb-btn img\{width:56px;height:56px;object-fit:contain/);
});

test('datos básicos visibles fuera del desplegable y una sola ayuda al comprar', () => {
    const html = renderPage(book({ bibliographic: { language: 'Español', format: 'Tapa blanda' } }), 'un-libro', false, '');
    const essentials = html.match(/<dl class="details book-essentials"[^>]*>([\s\S]*?)<\/dl>/)?.[1];
    assert.ok(essentials);
    for (const label of ['Autor', 'ISBN', 'Idioma', 'Formato', 'Condición']) {
        assert.ok(essentials.includes('<dt>' + label + '</dt>'));
    }
    assert.match(html, /class="purchase-alternatives"/);
    assert.doesNotMatch(html, /<a[^>]*class="wa-float"/);
    const paused = renderPage(book({ status: 'paused', available_quantity: 0 }), 'un-libro', false, '');
    assert.match(paused, /class="wa-float"/);
});

test('la compra está antes de la tabla de datos sin ocultar ISBN, idioma ni condición', () => {
    const html = renderPage(book({ bibliographic: { language: 'Español' } }), 'un-libro', false, '');
    const body = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
    const cart = body.indexOf('data-action="add-to-cart"');
    const essentials = body.indexOf('class="details book-essentials"');
    assert.ok(cart > 0 && cart < essentials);
    assert.ok(body.indexOf('class="price-box"') < cart);
    const details = body.slice(essentials, body.indexOf('</dl>', essentials));
    assert.match(details, /9788499809991/);
    assert.match(details, /Español/);
    assert.match(details, /Nuevo/);
});

test('la galería omite los logos conocidos y mantiene las posiciones originales de las fotos', () => {
    const urls = [
        '/preview-cover/MLU1/0/portada.webp',
        '/preview-cover/MLU1/3/eed924a9ecbe503f14c34dc6626aeff509374511ffcf20f06f522172f9797590.webp',
        '/preview-cover/MLU1/4/1965d41c371323ff00e38f74b691e0249ed0a941d279f99dadd4b2d016219152.webp',
        '/preview-cover/MLU1/5/contratapa.webp',
    ];
    const html = renderPage(book(), 'un-libro', false, '', '', [], null, urls);
    assert.doesNotMatch(html, /eed924a9ecbe503f14c34dc6626aeff509374511ffcf20f06f522172f9797590/);
    assert.doesNotMatch(html, /1965d41c371323ff00e38f74b691e0249ed0a941d279f99dadd4b2d016219152/);
    assert.ok(html.includes('/MLU1/0/portada.webp'));
    assert.ok(html.includes('/MLU1/5/contratapa.webp'));
    const main = html.slice(html.indexOf('<main>'), html.indexOf('<div class="info">'));
    assert.equal((main.match(/class="thumb-btn"/g) || []).length, 2);
});

test('la ruta alternativa de las dos imágenes verificadas también se excluye, sin afectar otros libros', () => {
    const urls = [
        'https://preview.example/book-cover/MLU640785075/cover.jpg',
        'https://preview.example/book-cover/MLU640785075/cover-4.jpg',
        'https://preview.example/book-cover/MLU640785075/cover-5.jpg',
        'https://preview.example/book-cover/MLU640785075/cover-6.jpg',
    ];
    const html = renderPage(book(), 'un-libro', true, '', '', [], null, urls);
    assert.ok(html.includes('/MLU640785075/cover-6.jpg'));
    assert.ok(!html.includes('/MLU640785075/cover-4.jpg'));
    assert.ok(!html.includes('/MLU640785075/cover-5.jpg'));
    const other = renderPage(book(), 'un-libro', true, '', '', [], null, urls.map(url => url.replace('MLU640785075', 'MLU2')));
    assert.ok(other.includes('/MLU2/cover-4.jpg'));
    assert.ok(other.includes('/MLU2/cover-5.jpg'));
});

test('la descripción de la edición revisada corrige caracteres defectuosos sin alterar el catálogo', () => {
    const item = book({ id: 'MLU640785075', description: 'Su profesor de universidadá Morrieá Schwartz, despues de muchos años, a traves de las conversaciones.' });
    const html = renderPage(item, 'un-libro', false, '');
    assert.match(html, /universidad, Morrie Schwartz/);
    assert.match(html, /después de muchos años, a través/);
    assert.doesNotMatch(html, /universidadá|Morrieá/);
    assert.ok(item.description.includes('universidadá'));
});

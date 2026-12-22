// Segunda tanda de retoques de front previos al concurso (3/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cutAuthorTail } from '../../shared/book-title-presentation.js';
import { displayBookTitle } from '../../shared/book-editorial-identity.js';
import { SITE_HEADER_NAV } from '../_shared/site-header.js';

test('el título pierde la cola que repite al autor, la editorial y la tapa', () => {
    assert.equal(
        cutAuthorTail('Despertando Al Gigante Interior - Robbins, Anthony - Debolsillo - Tapa Blanda', 'Robbins, Anthony'),
        'Despertando Al Gigante Interior',
    );
    assert.equal(cutAuthorTail('El Libro Rojo - Carl Gustav Jung', 'Carl Gustav Jung'), 'El Libro Rojo');
    assert.equal(cutAuthorTail('Ninfa Rota - De Alfredo Gómez Cerdá', 'Alfredo Gomez Cerda'), 'Ninfa Rota');
});

test('un subtítulo con guion no se corta si no es el autor', () => {
    const title = 'El Mal De Ojo - Historia, Magia Y Misterios';
    assert.equal(cutAuthorTail(title, 'Antonio Pagliarulo'), title);
    assert.equal(cutAuthorTail('Robbins, Anthony - Biografía', 'Robbins, Anthony'), 'Robbins, Anthony - Biografía', 'el autor al principio no es cola');
    assert.equal(cutAuthorTail('Poemas - Ana', 'Ana'), 'Poemas - Ana', 'autores muy cortos no se usan');
    assert.equal(cutAuthorTail('Sin Autor - Algo', ''), 'Sin Autor - Algo');
});

test('las tarjetas muestran el título limpio', () => {
    const item = { id: 'MLU1544936454', title: 'Despertando Al Gigante Interior - Robbins, Anthony - Debolsillo - Tapa Blanda', author: 'Robbins, Anthony' };
    assert.equal(displayBookTitle(item, undefined, {}), 'Despertando al Gigante Interior');
});

test('el menú de portada tiene seis accesos y deja en «Más» el resto de los destinos del sitio', () => {
    const src = readFileSync('astro-front/src/components/HomeBuscador.astro', 'utf8');
    const start = src.indexOf('<nav class="hs-menu"');
    const block = src.slice(start, src.indexOf('</nav>', start));
    const more = block.indexOf('<details');
    const hrefsOf = html => [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
    const main = hrefsOf(block.slice(0, more));
    const rest = hrefsOf(block.slice(more)).filter(h => !h.startsWith('#'));
    assert.deepEqual(main, ['/catalogo', '/temas', '/te-lo-traemos', '/regalos', '/pedir-libro/?tipo=exacto', '/quienes-somos/']);
    // Ningún destino del menú general se pierde: lo que no está entre los seis está en «Más».
    assert.deepEqual([...main, ...rest].sort(), SITE_HEADER_NAV.map(item => item.href).sort());
    assert.match(block, /<summary>Más<\/summary>/);
    assert.match(block, /href=\{vintage\.href\}>Amado Vintage</);
});

test('el menú de la vista previa V2 sigue el orden y los destinos del resto del sitio', () => {
    const header = readFileSync('astro-front/src/components/HomeV2Header.astro', 'utf8');
    for (const navName of ['v2-nav"', 'v2-mobile-nav"']) {
        const start = header.indexOf(`<nav class="${navName}`);
        const block = header.slice(start, header.indexOf('</nav>', start));
        const hrefs = [...block.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(h => !h.startsWith('#'));
        assert.deepEqual(hrefs, SITE_HEADER_NAV.map(item => item.href), navName);
    }
});

test('el aviso de cookies es compacto y reserva su espacio al pie mientras está abierto', () => {
    const script = readFileSync('astro-front/public/meta-tracking.js', 'utf8');
    const banner = script.slice(script.indexOf('function showBanner'), script.indexOf('function applyConfig'));
    assert.match(banner, /padding:10px 12px/);
    assert.match(banner, /flex-wrap:wrap/);
    assert.match(banner, /reserveBannerSpace\(box\)/);
    const hide = script.slice(script.indexOf('function hideBanner'), script.indexOf('function choose'));
    assert.match(hide, /releaseBannerSpace\(\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AUTHOR_DECK, longDate, nextEfemeride } from '../../shared/autores-mazo.js';
import { autoresMazoHtml } from '../../shared/autores-mazo-html.js';
import { TRAEMOS_AUTHORS, renderTraemosHubPage } from '../_shared/te-lo-traemos.js';
import { SITE_HEADER_NAV } from '../_shared/site-header.js';

const root = new URL('../../', import.meta.url);

test('mazo de autores: una carta por cada página de autor lista, más Stephen King', () => {
  const ready = TRAEMOS_AUTHORS.filter(author => author.ready).map(author => author.slug).sort();
  const deck = AUTHOR_DECK.filter(card => card.href.startsWith('/te-lo-traemos/')).map(card => card.slug).sort();
  assert.deepEqual(deck, ready);
  for (const card of AUTHOR_DECK.filter(c => c.href.startsWith('/te-lo-traemos/'))) {
    assert.equal(card.href, `/te-lo-traemos/${card.slug}`);
  }
  assert.ok(AUTHOR_DECK.some(card => card.href === '/libros-stephen-king-uruguay'));
});

test('mazo de autores: cada carta tiene dato, fechas válidas y tres portadas que existen', () => {
  for (const card of AUTHOR_DECK) {
    assert.ok(card.bio.length > 20, card.slug);
    assert.match(card.born, /^\d{4}-\d{2}-\d{2}$/, card.slug);
    if (card.died) assert.match(card.died, /^\d{4}-\d{2}-\d{2}$/, card.slug);
    assert.equal(card.covers.length, 3, card.slug);
    assert.ok(card.country && card.movement && card.style, card.slug);
    assert.ok(Array.isArray(card.awards) && card.awards.length <= 3, card.slug);
    for (const cover of card.covers) {
      assert.ok(existsSync(new URL(`astro-front/public${cover.image}`, root)), cover.image);
    }
  }
});

test('mazo de autores: la efeméride más cercana y el texto de la fecha', () => {
  const quiroga = AUTHOR_DECK.find(card => card.slug === 'horacio-quiroga');
  assert.equal(longDate(quiroga.born), '31 de diciembre de 1878');
  assert.deepEqual(nextEfemeride(quiroga, '2026-12-15'), {
    kind: 'born', days: 16, years: 148, text: 'El 31 de diciembre se cumplen 148 años de su nacimiento',
  });
  assert.equal(nextEfemeride(quiroga, '2026-12-31').text, 'Hoy se cumplen 148 años de su nacimiento');
  assert.equal(nextEfemeride(quiroga, '2027-02-18').text, 'Mañana se cumplen 90 años de su muerte');
  const king = AUTHOR_DECK.find(card => card.slug === 'stephen-king');
  assert.equal(nextEfemeride(king, '2026-12-15').kind, 'born');
});

test('mazo de autores: está en la portada y el menú lleva a los autores', () => {
  const home = readFileSync(new URL('astro-front/src/pages/index.astro', root), 'utf8');
  assert.match(home, /<HomeV2Authors \/>/);
  const header = readFileSync(new URL('astro-front/src/components/HomeV2Header.astro', root), 'utf8');
  assert.equal((header.match(/href="\/te-lo-traemos">Autores/g) || []).length, 2);
  const menu = readFileSync(new URL('astro-front/src/components/HomeBuscador.astro', root), 'utf8');
  assert.equal((menu.match(/href="\/te-lo-traemos">Autores/g) || []).length, 1);
  assert.ok(SITE_HEADER_NAV.some(item => item.href === '/te-lo-traemos' && item.label === 'Autores'));
  const component = autoresMazoHtml({ eyebrow: 'Autores', title: 'Mazo', lead: 'Cartas' });
  assert.match(component, /id="v2-autores"/);
  assert.equal((component.match(/class="v2-deck-item"/g) || []).length, AUTHOR_DECK.length);
  assert.doesNotMatch(component.replace(/<style>[\s\S]*?<\/style>/, ''), /únicamente|sólo|\$\s?\d/i);
});

test('mazo de autores: abre la página Autores, antes del índice, con el título principal', () => {
  const hub = renderTraemosHubPage();
  assert.ok(hub.indexOf('id="v2-autores"') > hub.indexOf('<main'));
  assert.ok(hub.indexOf('id="v2-autores"') < hub.indexOf('id="tlt-hub-title"'));
  assert.equal((hub.match(/<h1[ >]/g) || []).length, 1);
  assert.match(hub, /<h1 id="v2-deck-title"/);
  assert.match(hub, /<script type="module" src="\/autores-mazo\.js"><\/script>/);
  assert.ok(existsSync(new URL('astro-front/public/autores-mazo.js', root)));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPayload, changedPages, hashBody, newFichas, parseLocs, HOST, KEY_FILE,
} from '../indexnow/indexnow.mjs';

test('parseLocs lee las URLs del sitemap y descarta las de otros dominios', () => {
  const xml = `<urlset>
    <url><loc>https://www.amadolibros.com/catalogo</loc></url>
    <url><loc> https://www.amadolibros.com/libro/MLU1/a-b?x=1&amp;y=2 </loc></url>
    <url><loc>https://otro.com/x</loc></url></urlset>`;
  assert.deepEqual(parseLocs(xml), [
    'https://www.amadolibros.com/catalogo',
    'https://www.amadolibros.com/libro/MLU1/a-b?x=1&y=2',
  ]);
});

test('changedPages devuelve solo las páginas nuevas o con otro hash', () => {
  const prev = { '/a': hashBody('1'), '/b': hashBody('2') };
  const cur = { '/a': hashBody('1'), '/b': hashBody('3'), '/c': hashBody('4') };
  assert.deepEqual(changedPages(prev, cur), ['/b', '/c']);
  assert.deepEqual(changedPages({}, cur), ['/a', '/b', '/c']);
});

test('newFichas devuelve solo las fichas que no estaban', () => {
  assert.deepEqual(newFichas(['u1', 'u2'], ['u2', 'u3', 'u4']), ['u3', 'u4']);
  assert.deepEqual(newFichas([], ['u1']), ['u1']);
});

test('el payload apunta al host y a la clave publicada en la raíz', () => {
  const p = buildPayload('abc12345', ['https://www.amadolibros.com/x']);
  assert.equal(p.host, HOST);
  assert.equal(p.keyLocation, `https://${HOST}/${KEY_FILE}`);
  assert.deepEqual(p.urlList, ['https://www.amadolibros.com/x']);
});

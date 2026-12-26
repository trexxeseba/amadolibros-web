import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEBS,
  evaluarBuscador,
  evaluarPagina,
  evaluarWikidata,
  evaluarWikipedia,
  resumenWebs,
} from '../visibilidad/webs-analisis.mjs';

test('la lista tiene veinte webs distintas y cada página trae su testigo', () => {
  assert.equal(WEBS.length, 20);
  assert.equal(new Set(WEBS.map(web => web.sitio)).size, 20);
  for (const web of WEBS) if (web.pagina) assert.ok(web.testigo, web.nombre);
});

test('página: sin el testigo queda sin medir, nunca "no figura"', () => {
  assert.deepEqual(evaluarPagina('<p>Verificando que no sos un robot</p>', 'Escaramuza'), { medido: false, motivo: 'la página no cargó completa' });
  assert.deepEqual(evaluarPagina('<li>Escaramuza</li><li>Puro Verso</li>', 'Escaramuza'), { medido: true, figura: false });
  assert.deepEqual(evaluarPagina('<li>Escaramuza</li><li>Amado  Libros</li>', 'Escaramuza'), { medido: true, figura: true });
});

test('página: el nombre dentro de un script no cuenta', () => {
  assert.equal(evaluarPagina('<script>var q="amado libros"</script><li>Escaramuza</li>', 'Escaramuza').figura, false);
});

test('Wikidata y Wikipedia: figura cuando una entrada lleva el nombre', () => {
  assert.equal(evaluarWikidata({ search: [] }).figura, false);
  assert.equal(evaluarWikidata({ search: [{ label: 'Amado Nervo' }] }).figura, false);
  assert.equal(evaluarWikidata({ search: [{ label: 'Amado Libros', concepturi: 'http://www.wikidata.org/entity/Q1' }] }).url, 'http://www.wikidata.org/entity/Q1');
  assert.equal(evaluarWikidata({ error: 'x' }).medido, false);
  assert.equal(evaluarWikipedia({ query: { search: [{ title: 'Librerías de Montevideo', snippet: 'entre ellas <span>Amado</span> <span>Libros</span>' }] } }).figura, true);
  assert.equal(evaluarWikipedia({ query: { search: [{ title: 'Jorge Amado', snippet: 'sus libros' }] } }).figura, false);
  assert.equal(evaluarWikipedia({}).medido, false);
});

test('buscador: cuenta resultados del sitio pedido que nombran a la librería', () => {
  const resultados = [
    { url: 'https://otra.com/amado-libros', title: 'Amado Libros' },
    { url: 'https://www.elobservador.com.uy/nota', title: 'Librerías', description: 'Amado Libros trae títulos por encargo' },
  ];
  assert.deepEqual(evaluarBuscador(resultados, 'elobservador.com.uy'), { medido: true, figura: true, url: 'https://www.elobservador.com.uy/nota' });
  assert.equal(evaluarBuscador(resultados, 'brecha.com.uy').figura, false);
  assert.equal(evaluarBuscador([{ url: 'https://brecha.com.uy/x', title: 'El libro amado' }], 'brecha.com.uy').figura, false);
});

test('resumen: separa lo revisado de lo sin medir', () => {
  assert.match(resumenWebs([{ medido: true, figura: true }, { medido: true, figura: false }, { medido: false }]), /figura en 1 de 2 webs revisadas \(1 sin medir\)/);
  assert.match(resumenWebs([{ medido: false }]), /^Sin medir/);
});

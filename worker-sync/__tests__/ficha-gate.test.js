import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fichaRisk} from '../ficha-gate.js';
import {cargarListasFicticias} from './fixtures/listas-ficticias.js';
cargarListasFicticias();

const A=(id,value_name)=>({id,value_name});
const ficha=(attrs,extra={})=>({id:'MLU1',status:'active',domain_id:'MLU-BOOKS',name:'Cien años de soledad',attributes:attrs,...extra});

test('ficha limpia, física y con el mismo ISBN pasa',()=>{
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_GENRE','Literatura y ficción'),A('BOOK_FORMAT','Físico')]),{isbn:'9788497592208'}),null);
});

test('GPT 03/12: el ISBN digital de Ediciones Ficticias cargado como tapa blanda produce cero altas',()=>{
 // ML no tiene ficha para 9788410855823; la única ficha es la del papel (816) y sin GTIN en el detalle.
 const ficticia=ficha([A('BOOK_TITLE','Digitalizacion en las empresas:distintas perspectivas'),A('BOOK_PUBLISHER','Ediciones Ficticias'),A('BOOK_COVER','Blanda'),A('BOOK_VOLUME','1')],{name:'Digitalizacion En Las Empresas:distintas Perspectivas - More'});
 assert.ok(fichaRisk(ficticia,{isbn:'9788410855823'}));
 // Aun con título neutro y editorial neutra, un ISBN distinto o ausente retiene.
 assert.equal(fichaRisk(ficha([A('GTIN','9788410855816'),A('BOOK_PUBLISHER','Impedimenta')]),{isbn:'9788410855823'}),'ficha_isbn_distinto');
 assert.equal(fichaRisk(ficha([A('BOOK_COVER','Blanda'),A('BOOK_PUBLISHER','Impedimenta')]),{isbn:'9788410855823'}),'ficha_sin_isbn');
});

test('GPT 03/12: una ficha de catálogo inaccesible produce cero altas',()=>{
 assert.equal(fichaRisk(null,{isbn:'9788497592208'}),'ficha_ilegible');
 assert.equal(fichaRisk(undefined),'ficha_ilegible');
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208')],{status:'inactive'})),'ficha_inactiva');
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208')],{domain_id:'MLU-EBOOKS'})),'ficha_no_libro');
});

test('las fichas reales de las publicaciones moderadas quedan retenidas',()=>{
 // Curso Uno (MLU67036604): la ficha dice "Libro estudiante + libro digital + app".
 assert.ok(fichaRisk(ficha([A('BOOK_TITLE','CURSO UNO'),A('BOOK_PUBLISHER','Otra'),A('BOOK_VERSION','Libro estudiante + libro digital + app'),A('GTIN','9788853643636')],{name:'Curso Uno'}),{isbn:'9788853643636'}));
 assert.equal(fichaRisk(ficha([A('BOOK_GENRE','Escuela y educación'),A('GTIN','9788853643636')],{name:'Curso Uno'}),{isbn:'9788853643636'}),'ficha_escolar');
 assert.equal(fichaRisk(ficha([A('BOOK_SUBGENRES','Enseñanza Y Aprendizaje De Lenguas'),A('GTIN','9788861826885')],{name:'Curso Dos B1'}),{isbn:'9788861826885'}),'ficha_escolar');
 assert.equal(fichaRisk(ficha([A('NARRATION_TYPE','Curso (adultos)'),A('GTIN','9788861826823')],{name:'Curso Dos A2'}),{isbn:'9788861826823'}),'ficha_escolar');
 assert.ok(fichaRisk(ficha([A('BOOK_TITLE','Curso Dos A1 - Libro + Ebook Interattivo'),A('GTIN','9788861826762')],{name:'Curso Dos A1'}),{isbn:'9788861826762'}));
});

test('formato distinto de Físico retiene',()=>{
 for(const f of ['Digital','Audiolibro'])assert.equal(fichaRisk(ficha([A('BOOK_FORMAT',f),A('GTIN','9788497592208')]),{isbn:'9788497592208'}),'ficha_formato_no_fisico',f);
});

test('dos ISBN distintos en la ficha retienen',()=>{
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta')]),{searchResult:{attributes:[A('GTIN','9780000000002')]}}),'ficha_isbn_multiple');
});

test('los dos motores pasan por el control de ficha antes de asociarse',()=>{
 const hermes=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 const sbs=fs.readFileSync(new URL('../publication-meli.js',import.meta.url),'utf8');
 assert.match(hermes,/fichaRisk\(prod, \{isbn: ctx\.isbnPropio/);
 assert.ok(hermes.indexOf('fichaRisk(prod')<hermes.indexOf("ml.post('/items'"),'Hermes controla la ficha antes de publicar');
 assert.match(hermes,/ficha_ambigua/);
 assert.match(sbs,/fichaRisk\(product,\{isbn:row\.isbn/);
});

test('09/12/2026: una ficha sin editorial no se publica',()=>{
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208')]),{isbn:'9788497592208'}),'ficha_pi_sin_editorial');
});

test('18/12/2026: "misterio" como género de la ficha no frena; en el título o la serie sí',()=>{
 const base=[A('GTIN','9781784876777'),A('BOOK_PUBLISHER','Vintage'),A('BOOK_FORMAT','Físico')];
 // Policial con género "Misterio y suspenso": pasa (caso Extraños en un tren, 18/12/2026).
 assert.equal(fichaRisk(ficha([...base,A('BOOK_GENRE','Misterio y suspenso'),A('BOOK_SUBGENRES','Misterio')],{name:'Strangers On A Train'}),{isbn:'9781784876777'}),null);
 // La palabra en el nombre de la ficha sigue frenando (baja de Mercado Libre del 16/12/2026).
 assert.equal(fichaRisk(ficha([...base,A('BOOK_GENRE','Infantil')],{name:'Misterio en el museo'}),{isbn:'9781784876777'}),'ficha_pi_misterio');
 // También en la serie o la colección.
 assert.equal(fichaRisk(ficha([...base,A('BOOK_SERIE','Misterios a domicilio')],{name:'Tomo 2'}),{isbn:'9781784876777'}),'ficha_pi_misterio');
 // Con género misterio y otra palabra de riesgo en el nombre, gana la otra.
 assert.equal(fichaRisk(ficha([...base,A('BOOK_GENRE','Misterio')],{name:'Facsímil del manuscrito'}),{isbn:'9781784876777'}),'ficha_pi_copia');
});

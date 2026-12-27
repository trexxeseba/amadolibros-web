import test from 'node:test';
import assert from 'node:assert/strict';

import { CATALOG_URL } from '../_shared/catalog.js';
import {
  dedupeSpecialtyItems,
  isSpecialtyMatch,
  SEO_SPECIALTIES,
  specialtyPath,
} from '../_shared/seo-specialties.js';
import { onRequest } from '../especialidades/[[path]].js';
import { STATIC_SITEMAP_PAGES } from '../sitemap-pages.xml.js';

const ITEMS = [
  { id: 'MLU1', title: 'Manual de medicina clínica', author: 'Autora Médica', price: 2100, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/1.jpg' },
  { id: 'MLU2', title: 'Tratado de retina y glaucoma', author: 'Autor Ocular', price: 3200, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/2.jpg' },
  { id: 'MLU3', title: 'Técnicas de cirugía laparoscópica', author: 'Autor Quirúrgico', price: 4100, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/3.jpg' },
  { id: 'MLU4', title: 'Agricultura: cultivos, suelos y riego', author: 'Autora Agrícola', price: 1800, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/4.jpg' },
  { id: 'MLU5', title: 'Electrotecnia y máquinas eléctricas', author: 'Autor Técnico', isbn: '9780000000002', price: 2700, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/5.jpg' },
  { id: 'MLU7', title: 'Máquinas eléctricas: Electrotecnia', author: 'Autor Técnico', isbn: '9780000000002', price: 2800, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/7.jpg' },
  { id: 'MLU8', title: 'Manual de psicología clínica y psicodiagnóstico', author: 'Autora Clínica', isbn: '9780000000003', price: 2400, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/8.jpg' },
  { id: 'MLU9', title: 'Terapia de Aceptación y Compromiso para parejas', author: 'Autor ACT', isbn: '9780000000009', price: 3000, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/9.jpg' },
  { id: 'MLU10', title: 'Libro - Terapia De Aceptación Y Compromiso Para Parejas', author: 'Autor ACT', isbn: '9780000000009', price: 3100, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/10.jpg' },
  { id: 'MLU11', title: 'Homestuck, Book 4: Act 5 Act 1', author: 'Hussie', price: 4000, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/11.jpg' },
  { id: 'MLU12', title: 'Manual de EMDR y disociación', author: 'Autora Clínica', isbn: '9780000000012', price: 2500, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/12.jpg' },
  { id: 'MLU13', title: 'Libro - Manual De Emdr Y Disociación', author: 'Autora Clínica', isbn: '9780000000012', price: 2600, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/13.jpg' },
  { id: 'MLU14', title: 'El apego: teoría del vínculo', author: 'John Bowlby', isbn: '9780000000014', price: 2300, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/14.jpg' },
  { id: 'MLU15', title: 'No es un monstruo, es una herida: trauma emocional', author: 'Autora Divulgación', isbn: '9780000000015', price: 1900, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/15.jpg' },
  { id: 'MLU16', title: 'Botana: Farmacología Veterinaria', author: 'Botana López, Luis Miguel', isbn: '9780000000016', price: 3500, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/16.jpg' },
  { id: 'MLU17', title: 'Síndrome Respiratorio Bovino Guía Práctica', author: 'DeDonder, Keith D.', isbn: '9780000000017', price: 2900, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/17.jpg' },
  { id: 'MLU18', title: 'Libro Infantil Veterinaria: Moruchina Aprende Sobre Animales', author: 'Autora Infantil', isbn: '9780000000018', price: 900, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/18.jpg' },
  { id: 'MLU6', title: 'Cirugía agotada', price: 999, available_quantity: 0, status: 'paused' },
];

function context(id, { appEnv = 'production', query = '' } = {}) {
  return {
    request: new Request(`https://www.amadolibros.com${specialtyPath(id)}${query}`),
    params: { path: [id] },
    env: { APP_ENV: appEnv },
    data: {},
    waitUntil() {},
  };
}

test.beforeEach(() => {
  globalThis.caches = {
    default: {
      async match(request) {
        if (request.url === CATALOG_URL) return Response.json({ items: ITEMS });
        return null;
      },
      async put() {},
    },
  };
});

test('publica nueve especialidades fuertes, diferenciadas y sin páginas por país', () => {
  assert.equal(SEO_SPECIALTIES.length, 9);
  assert.equal(new Set(SEO_SPECIALTIES.map(item => item.id)).size, 9);
  assert.equal(new Set(SEO_SPECIALTIES.map(item => item.title)).size, 9);
  assert.equal(new Set(SEO_SPECIALTIES.map(item => item.h1)).size, 9);
  assert.equal(new Set(SEO_SPECIALTIES.map(item => item.description)).size, 9);
  assert.equal(new Set(SEO_SPECIALTIES.map(item => item.intro)).size, 9);
  for (const item of SEO_SPECIALTIES) {
    assert.ok(item.title.length <= 60, item.id);
    assert.ok(item.description.length >= 135, item.id);
    assert.ok(item.intro.length >= 220, item.id);
    assert.ok(item.topics.length >= 6, item.id);
    assert.ok(item.keywords.length >= 7, item.id);
  }
});

test('cada landing muestra catálogo real filtrado y SEO regional verificable', async () => {
  for (const specialty of SEO_SPECIALTIES) {
    const response = await onRequest(context(specialty.id));
    const html = await response.text();
    const expectedItem = ITEMS.find(item => isSpecialtyMatch(item, specialty) && item.status === 'active');

    assert.equal(response.status, 200, specialty.id);
    assert.ok(html.includes(`<title>${specialty.title}</title>`), specialty.id);
    assert.ok(html.includes(`<h1>${specialty.h1}</h1>`), specialty.id);
    assert.ok(html.includes(`href="https://www.amadolibros.com${specialtyPath(specialty.id)}"`), specialty.id);
    assert.match(html, /<meta name="robots" content="index, follow">/);
    assert.match(html, /"@type":"CollectionPage"/);
    assert.match(html, /"@type":"ItemList"/);
    assert.match(html, /"@type":"Service"/);
    assert.match(html, /<script src="\/analytics-events\.js" defer><\/script>/);
    assert.match(html, /"areaServed":\{"@type":"Country","name":"Uruguay"\}/);
    assert.match(html, /¿Consultás desde España o Latinoamérica\?/);
    assert.match(html, /eventual envío internacional se confirman caso a caso/);
    assert.doesNotMatch(html, /hreflang/);
    assert.ok(html.includes(expectedItem.title), specialty.id);
    assert.match(html, /\/book-cover\/MLU\d+\/cover\.jpg\?variant=v1-\d+-q85/);
    assert.match(html, /srcset="[^"]+240w,[^"]+360w,[^"]+480w"/);
    assert.doesNotMatch(html, /Cirugía agotada/);
  }
});

test('las especialidades no repiten dos publicaciones de la misma edición', () => {
  const electrotechnics = SEO_SPECIALTIES.find(item => item.id === 'electrotecnia');
  const matches = ITEMS.filter(item => isSpecialtyMatch(item, electrotechnics));
  assert.equal(matches.length, 2);
  assert.equal(dedupeSpecialtyItems(matches).length, 1);
});

test('el filtro exige palabras completas y evita coincidencias por fragmentos', () => {
  const agriculture = SEO_SPECIALTIES.find(item => item.id === 'agricultura');
  assert.equal(isSpecialtyMatch({ title: 'Las experiencias de Tiresias y el hombre griego' }, agriculture), false);
  const medicine = SEO_SPECIALTIES.find(item => item.id === 'medicina');
  assert.equal(isSpecialtyMatch({ title: 'Dosificación de medicamentos en el caballo' }, medicine), false);
  const psychology = SEO_SPECIALTIES.find(item => item.id === 'psicologia');
  assert.equal(isSpecialtyMatch({ title: 'Manual de psicología clínica' }, psychology), true);
  assert.equal(isSpecialtyMatch({ title: 'La psicología del dinero' }, psychology), false);
});

test('preview, parámetros y slugs no autorizados no crean URLs indexables', async () => {
  const preview = await onRequest(context('medicina', { appEnv: 'preview' }));
  assert.match(await preview.text(), /<meta name="robots" content="noindex, follow">/);

  const filtered = await onRequest(context('medicina', { query: '?utm_source=regional' }));
  assert.match(await filtered.text(), /<meta name="robots" content="noindex, follow">/);

  const unknown = await onRequest(context('tema-inventado'));
  assert.equal(unknown.status, 404);
  assert.match(await unknown.text(), /noindex, nofollow/);
});

test('sitemap y landing de encargos enlazan las nueve especialidades', async () => {
  const { onRequest: renderPillar } = await import('../libros-agotados-importados-uruguay.js');
  const pillar = await (await renderPillar()).text();
  for (const specialty of SEO_SPECIALTIES) {
    const path = specialtyPath(specialty.id);
    assert.ok(STATIC_SITEMAP_PAGES.includes(`https://www.amadolibros.com${path}`), specialty.id);
    assert.ok(pillar.includes(`href="${path}"`), specialty.id);
  }
});

test('psicoterapias contextuales: presentación propia, filtro preciso y consulta por WhatsApp', async () => {
  const specialty = SEO_SPECIALTIES.find(item => item.id === 'psicoterapias-contextuales');
  assert.ok(specialty);
  const words = specialty.presentation.join(' ').split(/\s+/).filter(Boolean).length;
  assert.ok(words >= 150 && words <= 300, `presentación de ${words} palabras`);
  const copy = [specialty.title, specialty.h1, specialty.description, specialty.intro, ...specialty.presentation, ...specialty.topics].join(' ');
  assert.doesNotMatch(copy, /únicamente|solo con|sólo|inteligencia artificial|\bIA\b|\$|plazo de entrega/i);

  const matches = ITEMS.filter(item => isSpecialtyMatch(item, specialty));
  assert.deepEqual(matches.map(item => item.id), ['MLU9', 'MLU10']);
  assert.equal(dedupeSpecialtyItems(matches).length, 1);
  assert.equal(isSpecialtyMatch({ title: 'Act Clínica Depresión Ansiedad Hayes' }, specialty), true);
  assert.equal(isSpecialtyMatch({ title: 'Terapia Dialéctico Comportamental Dbt Miller- Rathus' }, specialty), true);
  assert.equal(isSpecialtyMatch({ title: 'Mindfulness en la vida cotidiana' }, specialty), false);
  assert.equal(isSpecialtyMatch({ title: 'Homestuck, Book 4: Act 5 Act 1' }, specialty), false);

  const html = await (await onRequest(context(specialty.id))).text();
  assert.ok(html.includes('Para quién es y qué vas a encontrar'));
  assert.ok(html.includes('Consultar por WhatsApp'));
  assert.match(html, /href="https:\/\/wa\.me\/[^"]+"[^>]*>Consultar por WhatsApp/);
  assert.equal((html.match(/Terapia de Aceptación y Compromiso para parejas|Terapia De Aceptación Y Compromiso Para Parejas/gi) || []).length >= 1, true);
  assert.doesNotMatch(html, /Homestuck/);
  assert.ok(html.includes(`href="https://www.amadolibros.com${specialtyPath(specialty.id)}"`));
});

test('trauma, disociación y apego: presentación propia, filtro clínico y consulta por WhatsApp', async () => {
  const specialty = SEO_SPECIALTIES.find(item => item.id === 'trauma-y-apego');
  assert.ok(specialty);
  const words = specialty.presentation.join(' ').split(/\s+/).filter(Boolean).length;
  assert.ok(words >= 150 && words <= 300, `presentación de ${words} palabras`);
  const copy = [specialty.title, specialty.h1, specialty.description, specialty.intro, ...specialty.presentation, ...specialty.topics].join(' ');
  assert.doesNotMatch(copy, /únicamente|solo con|sólo|inteligencia artificial|\bIA\b|\$|plazo de entrega/i);

  const matches = ITEMS.filter(item => isSpecialtyMatch(item, specialty));
  assert.deepEqual(matches.map(item => item.id), ['MLU12', 'MLU13', 'MLU14']);
  assert.equal(dedupeSpecialtyItems(matches).length, 2);
  assert.equal(isSpecialtyMatch({ title: 'Curar El Trauma - Peter A. Levine' }, specialty), true);
  assert.equal(isSpecialtyMatch({ title: 'Aplicaciones Clínicas De La Teoría Polivagal' }, specialty), true);
  assert.equal(isSpecialtyMatch({ title: 'Criar Con Apego Seguro Crianza Respetuosa' }, specialty), false);
  assert.equal(isSpecialtyMatch({ title: 'Cuando Mamá Lastima: Sanación Del Trauma Maternal' }, specialty), false);

  const html = await (await onRequest(context(specialty.id))).text();
  assert.ok(html.includes('Para quién es y qué vas a encontrar'));
  assert.match(html, /href="https:\/\/wa\.me\/[^"]+"[^>]*>Consultar por WhatsApp/);
  assert.ok(html.includes('href="/libro/MLU14/'));
  assert.equal((html.match(/Manual de EMDR y disociación|Manual De Emdr Y Disociación/gi) || []).length >= 1, true);
  assert.doesNotMatch(html, /No es un monstruo/);
  assert.ok(html.includes(`href="https://www.amadolibros.com${specialtyPath(specialty.id)}"`));
});

test('veterinaria: presentación propia, filtro preciso y consulta por WhatsApp', async () => {
  const specialty = SEO_SPECIALTIES.find(item => item.id === 'veterinaria');
  assert.ok(specialty);
  const words = specialty.presentation.join(' ').split(/\s+/).filter(Boolean).length;
  assert.ok(words >= 150 && words <= 300, `presentación de ${words} palabras`);
  const copy = [specialty.title, specialty.h1, specialty.description, specialty.intro, ...specialty.presentation, ...specialty.topics].join(' ');
  assert.doesNotMatch(copy, /únicamente|solo con|sólo|inteligencia artificial|\bIA\b|\$|plazo de entrega/i);

  const matches = ITEMS.filter(item => isSpecialtyMatch(item, specialty));
  assert.deepEqual(matches.map(item => item.id), ['MLU16', 'MLU17']);
  assert.equal(isSpecialtyMatch({ title: 'Manual de Suturas en Veterinaria' }, specialty), true);
  assert.equal(isSpecialtyMatch({ title: 'Fertilidad y Obstetricia Equina' }, specialty), true);
  assert.equal(isSpecialtyMatch({ title: 'Inspección Ante Mortem Post Mortem En Animales De Producción' }, specialty), true);
  assert.equal(isSpecialtyMatch({ title: 'Libro Infantil Veterinaria Superstar' }, specialty), false);
  assert.equal(isSpecialtyMatch({ title: 'Jeringa Antigua Veterinaria Vidrio Metal Coleccion' }, specialty), false);
  assert.equal(isSpecialtyMatch({ title: 'Patrulla Canina Libro De Colorear' }, specialty), false);

  const html = await (await onRequest(context(specialty.id))).text();
  assert.ok(html.includes('Para quién es y qué vas a encontrar'));
  assert.match(html, /href="https:\/\/wa\.me\/[^"]+"[^>]*>Consultar por WhatsApp/);
  assert.ok(html.includes('Botana: Farmacología Veterinaria'));
  assert.ok(html.includes('Síndrome Respiratorio Bovino'));
  assert.doesNotMatch(html, /Moruchina/);
  assert.ok(html.includes(`href="https://www.amadolibros.com${specialtyPath(specialty.id)}"`));
});

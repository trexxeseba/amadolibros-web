import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PAUSED_SEO_COHORT,
  PAUSED_SEO_COHORT_META,
  isPausedProductInSeoCohort,
} from '../_shared/paused-seo-cohort.js';
import { appendBatch, selectNextBatch, selectPausedSeoCohort } from '../../scripts/seo/generate-paused-cohort.mjs';

function item(overrides = {}) {
  return {
    id: 'MLU1',
    title: 'Libro de prueba con datos reales',
    author: 'Autora de Prueba',
    isbn: '9788410301245',
    status: 'paused',
    available_quantity: 0,
    domain_id: 'MLU-BOOKS',
    thumbnail: 'https://http2.mlstatic.com/D_1-I.jpg',
    pictures: [
      'https://http2.mlstatic.com/D_1-O.jpg',
      'https://http2.mlstatic.com/D_2-O.jpg',
    ],
    catalog_listing: true,
    catalog_product_id: 'MLU-CATALOG-1',
    bibliographic: {
      language: 'Español',
      publication_year: '2024',
    },
    ...overrides,
  };
}

test('la cohorte publicada contiene 3.000 ediciones iniciales y la tanda 2 de 1.000, únicas y auditables', () => {
  assert.equal(PAUSED_SEO_COHORT.length, 4000);
  assert.equal(new Set(PAUSED_SEO_COHORT.map(entry => entry.id)).size, 4000);
  assert.equal(new Set(PAUSED_SEO_COHORT.map(entry => entry.isbn)).size, 4000);
  assert.ok(PAUSED_SEO_COHORT.every(entry => /^MLU\d+$/.test(entry.id)));
  assert.ok(PAUSED_SEO_COHORT.every(entry => /^(978|979)\d{10}$/.test(entry.isbn)));
  assert.ok(PAUSED_SEO_COHORT.every((entry, i) => (entry.tanda || 1) === (i < 3000 ? 1 : 2)), 'lo nuevo va al final');
  assert.equal(PAUSED_SEO_COHORT_META.historicalSelected, 130);
  assert.equal(PAUSED_SEO_COHORT_META.qualityFillSelected, 2870);
  assert.equal(PAUSED_SEO_COHORT_META.fallbackSelected, 0);
  assert.equal(PAUSED_SEO_COHORT_META.historicalImpressions, 754);
  assert.equal(PAUSED_SEO_COHORT_META.historicalClicks, 52);
});

test('la consulta de pertenencia normaliza el ID y no abre IDs ajenos', () => {
  const selected = PAUSED_SEO_COHORT[0].id;
  assert.equal(isPausedProductInSeoCohort(selected.toLowerCase()), true);
  assert.equal(isPausedProductInSeoCohort('MLU999999999'), false);
  assert.equal(isPausedProductInSeoCohort(null), false);
});

test('el generador conserva la URL con demanda, deduplica ISBN y excluye equivalentes activos', () => {
  const catalogItems = [
    item({
      id: 'MLU10',
      isbn: '9789876282703',
      status: 'active',
      available_quantity: 2,
      catalog_product_id: 'MLU-ACTIVE',
    }),
    item({ id: 'MLU20', isbn: '9789878629933', catalog_product_id: 'MLU-PAUSED-A' }),
    item({ id: 'MLU21', isbn: '9789878629933', catalog_product_id: 'MLU-PAUSED-B' }),
    item({ id: 'MLU30', isbn: '9788410301245', catalog_product_id: 'MLU-PAUSED-C' }),
    item({ id: 'MLU40', isbn: '9789876282703', catalog_product_id: 'MLU-PAUSED-D' }),
  ];
  const gscRows = [{
    keys: ['https://www.amadolibros.com/libro/MLU21/libro-con-demanda'],
    impressions: 12,
    clicks: 3,
    position: 7,
  }];

  const result = selectPausedSeoCohort({ catalogItems, gscRows, limit: 2 });
  assert.deepEqual(result.selected.map(candidate => candidate.item.id), ['MLU21', 'MLU30']);
  assert.equal(result.stats.historicalSelected, 1);
  assert.equal(result.stats.qualityFillSelected, 1);
  assert.equal(result.stats.rejectionCounts.activeEquivalent, 1);
});

test('una tanda nueva deja afuera lo ya abierto, lo repetido en encargos con precio y lo que no es libro', () => {
  const nuevo = (id, isbn, extra = {}) => item({ id, isbn, catalog_product_id: `C-${id}`, ...extra });
  const catalogItems = [
    nuevo('MLU1', '9788410301245'),
    nuevo('MLU2', '9789878629933'),
    nuevo('MLU3', '9789501298536', { title: 'Agenda de las brujas 2023' }),
    nuevo('MLU4', '9788408247487', { title: 'Historias inconscientes, vidas al límite' }),
    nuevo('MLU5', '9789876282703', { title: 'Una edición por ISBN' }),
    nuevo('MLU6', '9788425350528', { title: 'Sin año de edición', bibliographic: { language: 'Español' } }),
    nuevo('MLU7', '9789877370652', { title: 'Novela completa y abierta' }),
  ];
  const { selected, stats } = selectNextBatch({
    catalogItems,
    opened: [{ id: 'MLU1', isbn: '9788410301245' }],
    openedByHand: ['MLU2'],
    encargoSitemap: '<loc>https://x/libro/LIB9789876282703/otro</loc><loc>https://x/libro/MLU99/historias-inconscientes-vidas-al-limite</loc>',
  });
  assert.deepEqual(selected.map(c => c.item.id), ['MLU7', 'MLU6']);
  assert.deepEqual(stats, { sin_abrir: 5, aptas: 2, quedan: 0 });
  const antes = 'A = 1;\n\nexport const PAUSED_SEO_COHORT = Object.freeze([\n  viejo,\n]);\n\nconst PAUSED_SEO_COHORT_ID_SET = 1;\n';
  const despues = appendBatch(antes, { selected, tanda: 2, metadata: {} });
  assert.match(despues, /\n  viejo,\n  Object\.freeze\(\{"id":"MLU7".*"tanda":2\}\),\n/);
  assert.throws(() => appendBatch('otra cosa', { selected, tanda: 2, metadata: {} }));
});

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  correoMarkdown,
  dayOrdinal,
  flattenRichResults,
  inspectUrl,
  parseIsoDate,
  rotationSlice,
  sitemapUrls,
  summarizeInspectionRows,
} from '../../scripts/seo/gsc-inspection-rotation.mjs';

test('parsea fechas y ordinales UTC de forma estable', () => {
  assert.equal(parseIsoDate('2026-08-18').toISOString(), '2026-08-18T00:00:00.000Z');
  assert.equal(dayOrdinal('2026-08-19') - dayOrdinal('2026-08-18'), 1);
  assert.throws(() => parseIsoDate('2026-02-30'), /no es válida/);
});

test('extrae URLs de sitemap y decodifica entidades XML', () => {
  const xml = '<urlset><url><loc>https://www.amadolibros.com/libro/MLU1/a&amp;b</loc></url><url><loc>https://www.amadolibros.com/libro/MLU2/c</loc></url></urlset>';
  assert.deepEqual(sitemapUrls(xml), [
    'https://www.amadolibros.com/libro/MLU1/a&b',
    'https://www.amadolibros.com/libro/MLU2/c',
  ]);
});

test('600 por día cubren 2996 URLs en cinco bloques sin solapamiento', () => {
  const urls = Array.from({ length: 2996 }, (_, i) => `https://www.amadolibros.com/libro/MLU${String(i).padStart(7, '0')}/x`);
  const all = new Set();
  for (let ordinal = 0; ordinal < 5; ordinal += 1) {
    const slice = rotationSlice(urls, 600, ordinal);
    assert.equal(slice.cycleCount, 5);
    assert.equal(slice.rows.length, ordinal === 0 ? 600 : 599);
    for (const url of slice.rows) {
      assert.equal(all.has(url), false, `URL repetida antes de cerrar el ciclo: ${url}`);
      all.add(url);
    }
  }
  assert.equal(all.size, urls.length);
});

test('la rotación envuelve al terminar el ciclo y elimina duplicados de entrada', () => {
  const urls = ['c', 'b', 'a', 'a'];
  assert.deepEqual(rotationSlice(urls, 2, 0).rows, ['a', 'c']);
  assert.deepEqual(rotationSlice(urls, 2, 1).rows, ['b']);
  assert.deepEqual(rotationSlice(urls, 2, 2).rows, ['a', 'c']);
});

test('resume PASS, errores, coverage y canonical mismatch por cohorte', () => {
  const summary = summarizeInspectionRows([
    {
      page: 'https://example.com/a', cohort: 'by_request', verdict: 'PASS',
      coverageState: 'Submitted and indexed', pageFetchState: 'SUCCESSFUL',
      userCanonical: 'https://example.com/a', googleCanonical: 'https://example.com/a', error: '',
    },
    {
      page: 'https://example.com/b', cohort: 'by_request', verdict: 'NEUTRAL',
      coverageState: 'Discovered - currently not indexed', pageFetchState: 'UNKNOWN',
      userCanonical: 'https://example.com/b', googleCanonical: 'https://example.com/c', error: '',
    },
    {
      page: 'https://example.com/c', cohort: 'active', verdict: '', coverageState: '',
      pageFetchState: '', userCanonical: '', googleCanonical: '', error: 'HTTP 429',
    },
  ]);

  assert.equal(summary.requested, 3);
  assert.equal(summary.completed, 2);
  assert.equal(summary.pass, 1);
  assert.equal(summary.errors, 1);
  assert.equal(summary.canonicalMismatch, 1);
  assert.equal(summary.cohorts.by_request.pass, 1);
  assert.equal(summary.cohorts.active.errors, 1);
  assert.equal(summary.coverageStates['Submitted and indexed'], 1);
});

const RICH_RESULTS_FIXTURE = {
  verdict: 'PASS',
  detectedItems: [
    {
      richResultType: 'Merchant listings',
      items: [
        { name: 'Libro', issues: [{ issueMessage: 'Missing field "priceValidUntil"', severity: 'WARNING' }] },
        { name: 'Libro', issues: [{ issueMessage: 'Missing field "priceValidUntil"', severity: 'WARNING' }] },
      ],
    },
    { richResultType: 'Breadcrumbs', items: [{ name: 'Sin nombre' }] },
    {
      richResultType: 'Product snippets',
      items: [{ name: 'Libro', issues: [{ issueMessage: 'Missing field "image"', severity: 'ERROR' }] }],
    },
  ],
};

test('aplana tipos y problemas de resultados enriquecidos sin duplicar', () => {
  assert.deepEqual(flattenRichResults(RICH_RESULTS_FIXTURE), {
    richResultsVerdict: 'PASS',
    richResultTypes: 'Breadcrumbs | Merchant listings | Product snippets',
    richResultIssues: 'ERROR: Missing field "image" | WARNING: Missing field "priceValidUntil"',
  });
  assert.deepEqual(flattenRichResults(undefined), {
    richResultsVerdict: '', richResultTypes: '', richResultIssues: '',
  });
});

test('inspectUrl incorpora resultados enriquecidos y el resumen los cuenta', async () => {
  const fetchFn = async () => ({
    inspectionResult: {
      indexStatusResult: { verdict: 'PASS', coverageState: 'Submitted and indexed' },
      richResultsResult: RICH_RESULTS_FIXTURE,
    },
  });
  const ok = await inspectUrl({ page: 'https://example.com/a', cohort: 'active', rotationIndex: 0 }, { siteUrl: 's', accessToken: 't', fetchFn });
  assert.equal(ok.richResultTypes, 'Breadcrumbs | Merchant listings | Product snippets');

  const plain = await inspectUrl(
    { page: 'https://example.com/b', cohort: 'active', rotationIndex: 1 },
    { siteUrl: 's', accessToken: 't', fetchFn: async () => ({ inspectionResult: { indexStatusResult: { verdict: 'NEUTRAL' } } }) },
  );
  assert.equal(plain.richResultTypes, '');

  const failed = await inspectUrl(
    { page: 'https://example.com/c', cohort: 'active', rotationIndex: 2 },
    { siteUrl: 's', accessToken: 't', fetchFn: async () => { throw new Error('HTTP 429'); } },
  );
  assert.equal(failed.richResultIssues, '');
  assert.equal(failed.error, 'HTTP 429');

  const summary = summarizeInspectionRows([ok, plain, failed]);
  assert.equal(summary.richResults.withDetectedItems, 1);
  assert.equal(summary.richResults.withErrors, 1);
  assert.equal(summary.richResults.types['Merchant listings'], 1);
  assert.equal(summary.richResults.issues['WARNING: Missing field "priceValidUntil"'], 1);
});

test('el correo estima el total, separa Vintage y explica los motivos en castellano', () => {
  const md = correoMarkdown({
    date: '2026-12-23',
    selections: { active: { totalUrls: 1000 }, vintage: { totalUrls: 50 } },
    rows: [
      { cohort: 'active', verdict: 'PASS', coverageState: 'Enviada e indexada', error: '' },
      { cohort: 'active', verdict: 'NEUTRAL', coverageState: 'Rastreada: actualmente sin indexar', error: '' },
      { cohort: 'vintage', verdict: 'NEUTRAL', coverageState: 'Google no reconoce esta URL (desconocida)', error: '' },
      { cohort: 'vintage', verdict: '', coverageState: '', error: 'HTTP 500' },
    ],
  });
  assert.match(md, /\| En stock \| 2 \| 50 % \| 500 de 1000 \|/);
  assert.match(md, /\| Vintage por encargo, con precio \| 1 \| 0 % \| 0 de 50 \|/);
  assert.match(md, /Google las visitó y decidió no mostrarlas por ahora: \*\*1\*\*/);
  assert.match(md, /Google todavía no las conoce: \*\*1\*\*/);
  assert.match(md, /no contestó por 1 fichas/);
});

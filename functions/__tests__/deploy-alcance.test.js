import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  FILTRO_DEPLOY,
  afectaLaWeb,
  archivosQueDespliegan,
  cierreDeImportaciones,
  leerFiltroDeWorkflow,
  scriptsDeWorkflow,
} from '../../scripts/ops/deploy-alcance.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEPLOY_YML = readFileSync(path.join(RAIZ, '.github/workflows/deploy.yml'), 'utf8');

// Carpetas que se publican enteras: el sitio, las funciones, lo compartido,
// las migraciones que aplica el despliegue y el public/ de donde el build lee
// home.json.
const BASE = /^(astro-front|functions|shared|migrations|public)\//;
const ES_PRUEBA = ruta => /(^|\/)__tests__\//.test(ruta) || /\.test\.m?js$/.test(ruta);

function archivosDelRepo() {
  return execFileSync('git', ['ls-files'], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n')
    .filter(Boolean);
}

function loQueSePublica() {
  const entradas = [
    ...archivosDelRepo().filter(ruta => BASE.test(ruta) && !ES_PRUEBA(ruta)),
    'wrangler.toml',
    '.github/workflows/deploy.yml',
    ...scriptsDeWorkflow(DEPLOY_YML),
  ];
  return cierreDeImportaciones(RAIZ, entradas);
}

test('deploy.yml y FILTRO_DEPLOY tienen exactamente la misma lista', () => {
  assert.deepEqual(
    leerFiltroDeWorkflow(DEPLOY_YML),
    [...FILTRO_DEPLOY],
    'La lista paths de .github/workflows/deploy.yml y FILTRO_DEPLOY (scripts/ops/deploy-alcance.mjs) '
      + 'tienen que ser idénticas y en el mismo orden: el control de frescura usa la segunda para '
      + 'saber si producción quedó atrás.',
  );
});

test('el filtro arranca en «todo despliega» y usa sólo patrones que el traductor entiende', () => {
  assert.equal(FILTRO_DEPLOY[0], '**');
  for (const patron of FILTRO_DEPLOY) {
    assert.match(patron, /^!?[A-Za-z0-9_.\/*-]+$/, `Patrón fuera del subconjunto soportado: ${patron}`);
    assert.ok(!patron.includes('***'), `Patrón inválido: ${patron}`);
  }
});

test('nada de lo que se publica quedó del lado de «no despliega»', () => {
  const { archivos, sinResolver } = loQueSePublica();

  assert.deepEqual(
    sinResolver,
    [],
    'Hay importaciones relativas que no se pudieron seguir; sin eso no se puede asegurar qué se publica.',
  );
  // Si el recorrido se rompiera y devolviera casi nada, la prueba pasaría sin
  // defender nada.
  assert.ok(archivos.length > 800, `El recorrido encontró sólo ${archivos.length} archivos.`);

  const salteados = archivos.filter(ruta => !afectaLaWeb(ruta));
  assert.deepEqual(
    salteados,
    [],
    'Estos archivos llegan a la web pero el filtro de deploy.yml los saltea, así que un cambio ahí '
      + 'no se publicaría. Sumá su carpeta a paths en .github/workflows/deploy.yml y a FILTRO_DEPLOY '
      + 'en scripts/ops/deploy-alcance.mjs (después de la línea que la excluye).',
  );
});

test('los scripts que corre deploy.yml cuentan como web', () => {
  const scripts = scriptsDeWorkflow(DEPLOY_YML);
  for (const esperado of [
    'scripts/validate-ci.sh',
    'scripts/generate-home-json.js',
    'scripts/smoke-production.js',
    'scripts/smoke-public-catalog.mjs',
  ]) {
    assert.ok(scripts.includes(esperado), `deploy.yml ya no corre ${esperado}: revisar esta prueba.`);
  }
  for (const script of scripts) assert.equal(afectaLaWeb(script), true, script);
});

test('lo publicado no depende de cómo trate GitHub los nombres que empiezan con punto', () => {
  // Si `**` no alcanzara a un archivo con punto inicial, un cambio ahí no
  // desplegaría. Hoy el único publicado es inerte (deploy.yml fija la versión
  // de Node). Si aparece otro, hay que sumarlo a paths con su ruta literal,
  // como está .github/workflows/deploy.yml.
  const conPunto = loQueSePublica().archivos
    .filter(ruta => ruta.split('/').some(parte => parte.startsWith('.')))
    .filter(ruta => !FILTRO_DEPLOY.includes(ruta));
  assert.deepEqual(conPunto, ['astro-front/.nvmrc']);
});

test('lo que llega a la web despliega', () => {
  for (const ruta of [
    'astro-front/src/pages/index.astro',
    'astro-front/public/cart.js',
    'astro-front/package-lock.json',
    'functions/api/checkout.js',
    'functions/_shared/pricing.js',
    'functions/libro/[[path]].js',
    'shared/whatsapp-messages.js',
    'migrations/0031_nueva.sql',
    'wrangler.toml',
    'public/home.json',
    'worker-sync/ml-sales.js',
    'worker-sync/vintage-pricing.js',
    'scripts/validate-ci.sh',
    'scripts/smoke-production.js',
    'scripts/vintage-local/sku.mjs',
    '.github/workflows/deploy.yml',
  ]) {
    assert.equal(afectaLaWeb(ruta), true, ruta);
  }
});

test('ante la duda, despliega', () => {
  for (const ruta of [
    'carpeta-nueva/algo.js',
    'data/regalos.json',
    'src/amadolibros-sync.js',
    'package.json',
    'functions/README.md',
    'astro-front/NOTAS.md',
    'worker-sync/README.md',
    '',
  ]) {
    assert.equal(afectaLaWeb(ruta), true, ruta || '(vacío)');
  }
});

test('lo que no se publica no despliega', () => {
  for (const ruta of [
    'servidor/arranque.yml',
    'servidor/README.md',
    'docs/librerias-servidor.md',
    'docs/sub/carpeta/nota.md',
    'CLAUDE.md',
    '.claude/settings.json',
    '.github/workflows/ci.yml',
    '.github/workflows/deploy-freshness.yml',
    'functions/__tests__/checkout.test.js',
    'functions/api/__tests__/orders.test.js',
    'astro-front/src/lib/__tests__/cart.test.js',
    'worker-sync/__tests__/ml-sales.test.js',
    'scripts/vintage-local/__tests__/sku.test.mjs',
    'scripts/vintage-cloud/run.mjs',
    'scripts/librerias/catalogo.mjs',
    'scripts/ops/deploy-alcance.mjs',
    'scripts/__tests__/partes.test.mjs',
    'agentes-ml/src/cliente.mjs',
    'hermes-monitor/lib.mjs',
    'precio-ganador/src/config.mjs',
    'worker-vintage-vigia/src/index.js',
  ]) {
    assert.equal(afectaLaWeb(ruta), false, ruta);
  }
});

test('una lista de archivos: alcanza con uno que llegue a la web', () => {
  assert.deepEqual(archivosQueDespliegan(['servidor/a.sh', 'docs/b.md']), []);
  assert.deepEqual(
    archivosQueDespliegan(['servidor/a.sh', 'functions\\api\\x.js', './shared/y.js']),
    ['functions/api/x.js', 'shared/y.js'],
  );
});

test('sin lista de archivos no se decide: quien llama tiene que desplegar', () => {
  assert.equal(archivosQueDespliegan(null), null);
  assert.equal(archivosQueDespliegan(undefined), null);
});

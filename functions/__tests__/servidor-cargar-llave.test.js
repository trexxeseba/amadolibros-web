// Carga de la llave de librerías del lado del servidor (servidor/cargar-llave.sh), con carpetas, Cloudflare y llaves
// de mentira: no toca el servidor ni ninguna clave real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const SCRIPT = new URL('../../servidor/cargar-llave.sh', import.meta.url).pathname;

test('cargar la llave en el servidor: la usa recién cuando el acceso la reconoce, y no deja restos ni la muestra', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llave-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const etc = path.join(dir, 'etc'), bin = path.join(dir, 'bin'), usada = path.join(etc, 'librerias.secret'), registro = path.join(dir, 'registro');
  fs.mkdirSync(etc); fs.mkdirSync(bin);
  const programa = (n, cuerpo) => fs.writeFileSync(path.join(bin, n), '#!/bin/bash\n' + cuerpo, {mode: 0o755});
  programa('chown', 'exit 0\n');
  programa('systemctl', `echo "systemctl $*" >> "${registro}"\n`);
  // El acceso de mentira: reconoce la llave que diga el archivo "cloudflare".
  programa('curl', `echo "curl $*" >> "${registro}"\nK=$(sed -n 's/.*Bearer \\([0-9a-f]*\\).*/\\1/p')\n[ "$K" = "$(cat "${dir}/cloudflare" 2>/dev/null)" ] && echo '{"ok":true}' || echo '{"ok":false}'\n`);
  const correr = (orden, input = '') => {
    const r = spawnSync('bash', [SCRIPT, orden], {input, encoding: 'utf8', env: {...process.env, PATH: bin + ':' + process.env.PATH, VINTAGE_ETC: etc, VINTAGE_LLAVE_INTENTOS: '2', VINTAGE_LLAVE_PAUSA: '0'}});
    return [r.status, r.stdout.trim(), r.stderr];
  };
  const llaves = () => fs.readdirSync(etc).filter(f => f !== 'librerias-encendido'), encendido = () => fs.existsSync(path.join(etc, 'librerias-encendido'));
  const texto = k => `LIBRERIAS_URL=https://amado-librerias.prueba.workers.dev\nLIBRERIAS_TOKEN=${k}\n`;
  const envio = k => texto(k).trimEnd() + '\r\n'; // como lo manda Windows
  const A = 'a'.repeat(64), B = 'b'.repeat(64), VIEJA = '0'.repeat(64), solo = ['librerias.secret'];
  fs.writeFileSync(usada, texto(VIEJA));
  // Mal recibida (cortada, con marca inicial, otro sitio, líneas de más): no queda nada aparte.
  for (const mala of ['', envio('a'.repeat(63)), '\ufeff' + envio(A), envio('\ufeff' + A), envio(A).replace('amado-librerias', 'otro'), envio(A) + 'OTRA=1\n', envio(A).split('\n')[0]])
    assert.deepEqual(correr('preparar', mala).slice(0, 2), [1, 'llave_mal_recibida']);
  assert.deepEqual(fs.readdirSync(etc), solo);
  // Preparada, pero el acceso no la reconoce: sigue la anterior y no quedan restos.
  assert.deepEqual(correr('preparar', envio(A)), [0, 'preparada', '']);
  assert.equal(fs.readFileSync(usada, 'utf8'), texto(VIEJA), 'preparar no cambia la que se usa');
  assert.deepEqual(correr('activar'), [1, 'acceso_no_la_reconoce', '']);
  assert.equal(fs.readFileSync(usada, 'utf8'), texto(VIEJA));
  assert.deepEqual(fs.readdirSync(etc), solo);
  assert.deepEqual(correr('activar'), [1, 'sin_llave_preparada', '']);
  assert.equal(correr('preparar', envio(A))[1], 'preparada');
  assert.equal(correr('descartar')[1], 'descartada');
  assert.deepEqual(fs.readdirSync(etc), solo);
  assert.equal(encendido(), false, 'sin llave reconocida, el lector no se prende');
  // Reconocida: pasa a ser la que se usa, sin saltos de línea de Windows, y el lector queda prendido.
  fs.writeFileSync(path.join(dir, 'cloudflare'), B);
  correr('preparar', envio(B));
  assert.deepEqual(correr('activar'), [0, 'activada', '']);
  assert.equal(fs.readFileSync(usada, 'utf8'), texto(B));
  assert.equal(fs.statSync(usada).mode & 0o777, 0o600);
  assert.deepEqual(llaves(), solo); assert.equal(encendido(), true);
  const dicho = fs.readFileSync(registro, 'utf8');
  assert.match(dicho, /systemctl enable vintage-librerias\.service\nsystemctl restart vintage-librerias\.service/);
  assert.ok(!dicho.includes(A) && !dicho.includes(B), 'la llave no va en los argumentos de otro programa');
});

test('paso 2 de Windows: el servidor la recibe aparte, va a Cloudflare y recién ahí se activa', () => {
  const ps = fs.readFileSync(new URL('../../servidor/windows/2-llave-librerias.ps1', import.meta.url), 'utf8');
  const orden = ["Servidor 'listo'", "Servidor 'preparar'", 'secret put', "Servidor 'activar'"].map(x => ps.indexOf(x));
  assert.ok(orden.every((n, i) => n > 0 && (i === 0 || n > orden[i - 1])), String(orden));
  assert.match(ps, /StrictHostKeyChecking=yes/, 'sólo habla con el servidor conocido');
  assert.match(ps, /\$OutputEncoding = \[System\.Text\.Encoding\]::ASCII/);
  assert.match(ps, /WRANGLER_LOG_SANITIZE = 'true'/);
});

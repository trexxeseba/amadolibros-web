// Pase de claves de GitHub al servidor (servidor/recibir-claves.sh), con carpetas y claves de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const leer = p => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SCRIPT = new URL('../../servidor/recibir-claves.sh', import.meta.url).pathname;
const FLUJO = leer('.github/workflows/pasar-claves-servidor.yml');

test('pase de claves: sólo las abre el servidor, una vez, y nunca muestra un valor', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pase-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const etc = path.join(dir, 'etc'), bin = path.join(dir, 'bin'), final = path.join(etc, 'publicadores.secret');
  fs.mkdirSync(etc); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'chown'), '#!/bin/bash\nexit 0\n', {mode: 0o755});
  const env = {...process.env, PATH: bin + ':' + process.env.PATH, VINTAGE_ETC: etc};
  const correr = (orden, input = '') => { const r = spawnSync('bash', [SCRIPT, orden], {input, encoding: 'utf8', env}); return [r.status, r.stdout.trim(), r.stderr]; };
  // El mismo comando que corre GitHub, sacado del workflow.
  const comando = FLUJO.slice(FLUJO.indexOf('          jq -n '), FLUJO.indexOf('          test -s'));
  const claves = {CLOUDFLARE_ACCOUNT_ID: 'cuenta', CLOUDFLARE_ADMIN_API_TOKEN: 'ficticio-admin', CLOUDFLARE_API_TOKEN: '', SBS_EMAIL: 'a@b.c', SBS_PASSWORD: 'P#$ "\\ ñ=1', IP_RISK_LISTS_TOKEN: 'ficticio-ip', RESEND_API_KEY: 'ficticio-mail\r\n', PRECIO_GANADOR_EMAIL_TO: 'x@y.z'};
  const cerrar = (candado, valores = claves) => {
    fs.writeFileSync(path.join(dir, 'cierra'), Buffer.from(candado, 'base64'));
    const r = spawnSync('bash', ['-euo', 'pipefail', '-c', comando], {encoding: 'utf8', env: {...process.env, ...valores, RUNNER_TEMP: dir}});
    assert.equal(r.status, 0, r.stderr); return fs.readFileSync(path.join(dir, 'claves-cerradas.txt'), 'utf8');
  };
  const abrir = () => { const r = correr('abrir'); assert.equal(r[0], 0, r[2]); assert.match(r[1], /^[A-Za-z0-9+/=]{1000,6000}$/); assert.doesNotMatch(Buffer.from(r[1], 'base64').toString(), /PRIVATE/); return r[1]; };

  fs.writeFileSync(final, 'ANTERIOR=1\n');
  assert.deepEqual(correr('recibir', 'x'), [1, 'sin_candado', '']);
  const c1 = abrir(), viejo = cerrar(c1);
  assert.deepEqual(correr('recibir', viejo.slice(0, 800)), [1, 'no_abre', '']);
  assert.deepEqual(correr('recibir', cerrar(c1, {...claves, SBS_PASSWORD: ''})), [1, 'falta:SBS_PASSWORD', '']);
  assert.deepEqual(correr('recibir', cerrar(c1, {...claves, SBS_PASSWORD: "con'comilla"})), [1, 'forma:SBS_PASSWORD', '']);
  assert.equal(fs.readFileSync(final, 'utf8'), 'ANTERIOR=1\n', 'si algo falla, quedan las que había');
  // Otro candado: lo cerrado con el anterior ya no abre.
  const c2 = abrir();
  assert.deepEqual(correr('recibir', viejo), [1, 'no_abre', '']);
  assert.deepEqual(correr('recibir', cerrar(c2) + '\r\n'), [0, 'guardadas', '']);
  const txt = fs.readFileSync(final, 'utf8');
  assert.ok(txt.includes(`SBS_PASSWORD='${claves.SBS_PASSWORD}'\n`)); assert.ok(txt.includes("RESEND_API_KEY='ficticio-mail'\n"), 'el salto pegado al final se saca'); assert.doesNotMatch(txt, /CLOUDFLARE_API_TOKEN|ANTERIOR/);
  assert.equal(fs.statSync(final).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(etc), ['publicadores.secret'], 'el candado se destruye al usarlo');
  // Candado vencido, y cancelar.
  const c3 = abrir(), hora = Date.now() / 1000 - 3700; fs.utimesSync(path.join(etc, '.pase-claves', 'abre'), hora, hora);
  assert.deepEqual(correr('recibir', cerrar(c3)), [1, 'candado_vencido', '']);
  abrir(); assert.deepEqual(correr('cancelar'), [0, 'cancelado', '']); assert.deepEqual(fs.readdirSync(etc), ['publicadores.secret']);
});

test('pase de claves: el workflow sólo corre a mano en main y no imprime nada', () => {
  assert.match(FLUJO, /workflow_dispatch/); assert.doesNotMatch(FLUJO, /schedule:|pull_request|push:/);
  assert.match(FLUJO, /if: github\.ref == 'refs\/heads\/main'/); assert.doesNotMatch(FLUJO, /set -x|cat |\$\{\{ inputs\.[a-z]+ \}\}"/);
  const ps = leer('servidor/windows/4-claves-publicadores.ps1');
  assert.match(ps, /StrictHostKeyChecking=yes/); assert.doesNotMatch(ps, /secrets\.|encendido/);
});

test('revisar la forma: dice qué clave está mal y por qué, sin el valor', () => {
  const revisar = FLUJO.slice(FLUJO.indexOf('          MAL='), FLUJO.indexOf("          printf '%s' \"$CANDADO\""));
  const bien = {CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_ADMIN_API_TOKEN: 'a', CLOUDFLARE_API_TOKEN: '', SBS_EMAIL: 'a', SBS_PASSWORD: 'a', IP_RISK_LISTS_TOKEN: 'a', RESEND_API_KEY: 'a\r\n', PRECIO_GANADOR_EMAIL_TO: 'a', CANDADO: 'revisar'};
  const ver = x => { const r = spawnSync('bash', ['-euo', 'pipefail', '-c', revisar], {encoding: 'utf8', env: {...process.env, ...bien, ...x}}); return [r.status, r.stdout.trim(), r.stderr]; };
  assert.deepEqual(ver({}), [0, 'La forma de las claves está bien.', '']);
  assert.deepEqual(ver({RESEND_API_KEY: 'secreto\nsecreto'}), [1, 'RESEND_API_KEY: trae un salto de línea u otro control en el medio', '']);
  assert.deepEqual(ver({SBS_PASSWORD: "secreto'"}), [1, 'SBS_PASSWORD: trae una comilla simple', '']);
  assert.deepEqual(ver({SBS_EMAIL: '\n'}), [1, 'SBS_EMAIL: falta', '']);
});

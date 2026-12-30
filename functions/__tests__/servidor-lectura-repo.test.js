// Llave de sólo lectura del repositorio en el servidor (servidor/lectura-repo.sh y servidor/llave-repo.sh).
// Sin llave todo lee como siempre; con llave va por SSH; si la llave falla vuelve a leer sin credencial; nada muestra la llave.
// Corre los scripts reales contra un repositorio de mentira; "GitHub por SSH" es un ssh de mentira que anota cómo lo llamaron.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/');
const leerRepo = f => fs.readFileSync(RAIZ + f, 'utf8');
const GITHUB = 'https://github.com/trexxeseba/amadolibros-web.git', SSH = 'git@github.com:trexxeseba/amadolibros-web.git';
const SECRETO = 'PARTE-PRIVADA-QUE-NO-SE-VE', CLAVE = 'clave-que-no-se-ve';
const git = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], {cwd, encoding: 'utf8'}); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

// Un repositorio "origen" con lo que necesitan los tres lectores, un ssh de mentira que lo sirve, y una llave ficticia.
function mundo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lectura-repo-')).replaceAll('\\', '/'); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const p = (...x) => [dir, ...x].join('/'), origen = p('origen');
  const escribir = (f, x) => { fs.mkdirSync(path.dirname(p('origen', f)), {recursive: true}); fs.writeFileSync(p('origen', f), x); };
  const programa = (f, x) => { fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, '#!/bin/bash\n' + x + '\n', {mode: 0o755}); };
  // SSH_MODO: rechaza (GitHub no acepta la llave), se_corta (acepta el primer pedido y después no), cuelga (no contesta).
  programa(p('bin/ssh'), `echo "$*" >> "${p('ssh')}"
case "\${SSH_MODO:-}" in
  rechaza) echo "Permission denied (publickey)." >&2; exit 255;;
  se_corta) [ "$(wc -l < "${p('ssh')}")" -le 1 ] || exit 255;;
  cuelga) sleep 20; exit 255;;
esac
exec git upload-pack "${origen}"`);
  programa(p('bin/systemctl'), `echo "systemctl $*" >> "${p('registro')}"`);
  programa(p('bin/chown'), `echo "$*" >> "${p('chown')}"`);
  programa(p('bin/runuser'), 'shift 3\nexec "$@"');
  if (spawnSync('bash', ['-c', 'command -v flock']).status !== 0) programa(p('bin/flock'), 'exit 0');
  fs.mkdirSync(origen); git(origen, 'init', '-q', '-b', 'main');
  escribir('servidor/instalar.sh', `echo "instala" >> "${p('registro')}"\n`);
  for (const f of ['servidor/lectura-repo.sh', 'servidor/github-known-hosts']) escribir(f, leerRepo(f));
  escribir('scripts/vintage-local/campaign.json', JSON.stringify({ejecutor: 'nube', nube: {modo: 'real'}}));
  escribir('scripts/vintage-cloud/ritmo-auto.mjs', '');
  escribir('scripts/vintage-cloud/key.mjs', `import fs from 'node:fs';if(process.argv[2]==='crear'){console.log('::add-mask::${CLAVE}');fs.appendFileSync(process.env.GITHUB_ENV,'VINTAGE_RENEW_SECRET=${CLAVE}\\n');}else fs.appendFileSync(process.env.ANOTAR,'borrar\\n');`);
  escribir('scripts/vintage-cloud/run.mjs', `import fs from 'node:fs';const a=process.argv;fs.appendFileSync(process.env.ANOTAR,'run '+a[a.indexOf('--accion')+1]+' '+fs.existsSync(process.env.VINTAGE_HERMES_PUBLICADAS??'')+'\\n');`);
  escribir('scripts/vintage-cloud/aviso.mjs', `import fs from 'node:fs';fs.appendFileSync(process.env.ANOTAR,'aviso '+process.argv.includes('--fallo')+'\\n');`);
  git(origen, 'add', '-A'); git(origen, 'commit', '-q', '-m', 'v1'); git(origen, 'branch', 'servidor-aprobado');
  git(origen, 'checkout', '-q', '-b', 'hermes-datos'); escribir('publicadas-vintage.json', '{}'); git(origen, 'add', '-A'); git(origen, 'commit', '-q', '-m', 'd'); git(origen, 'checkout', '-q', 'main');
  fs.writeFileSync(p('llave'), SECRETO + '\n');
  const lineas = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean) : [];
  // Sólo SSH (el de mentira) y archivos locales: si algo quisiera salir a GitHub de verdad, git lo corta.
  const env = (extra = {}) => ({...process.env, PATH: p('bin') + path.delimiter + process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'ssh:file', VINTAGE_REPO_SSH: SSH, ...extra});
  const correr = (args, extra) => { fs.rmSync(p('ssh'), {force: true}); const r = spawnSync('bash', args, {encoding: 'utf8', env: env(extra)}); return {rc: r.status, salida: r.stdout + r.stderr, stdout: r.stdout, ssh: lineas(p('ssh'))}; };
  return {dir, p, origen, publica: 'file://' + origen, privada: 'file://' + p('privado'), correr, lineas, programa, env};
}
const sinSecreto = (...r) => { for (const x of r) { assert.ok(!x.salida.includes(SECRETO), 'la llave no aparece en la salida'); assert.doesNotMatch(x.salida, /PRIVATE KEY|SHA256:/, 'ni la parte privada ni la huella'); } };

test('lectura-repo.sh: sin llave no cambia nada; con llave va por SSH a GitHub; si falla, sigue sin credencial', t => {
  const m = mundo(t);
  // elegir(LLAVE, DIRECCION, ...ORDEN): elige la lectura, dice cómo quedó y corre la orden con esa lectura.
  const elegir = (llave, direccion, extra, ...orden) => m.correr(['-c', '. "$1"; elegir_lectura "$2" "$3"; echo "estado=$LECTURA_REPO pedidos_cambiados=${GIT_CONFIG_COUNT:-0}"; shift 3; "$@"', '_', RAIZ + 'servidor/lectura-repo.sh', llave, direccion, ...orden], extra);

  const sin = elegir(m.p('no-hay'), m.publica, {}, 'git', 'ls-remote', m.publica, 'HEAD');
  assert.equal(sin.rc, 0, sin.salida); assert.match(sin.stdout, /^estado=anonimo pedidos_cambiados=0\n[0-9a-f]{40}\tHEAD\n$/);
  assert.deepEqual(sin.ssh, [], 'sin llave no se usa SSH: lee por la dirección de siempre');

  // La dirección SSH sale de la de GitHub. El pedido que sigue usa la dirección de siempre y git lo manda por SSH.
  const con = elegir(m.p('llave'), GITHUB, {VINTAGE_REPO_SSH: ''}, 'git', 'ls-remote', GITHUB, 'HEAD');
  assert.equal(con.rc, 0, con.salida); assert.match(con.stdout, /^estado=con_credencial pedidos_cambiados=2\n[0-9a-f]{40}\tHEAD\n$/);
  assert.equal(con.ssh.length, 2, 'la prueba de la llave y el pedido');
  for (const l of con.ssh) {
    assert.match(l, / git@github\.com git-upload-pack 'trexxeseba\/amadolibros-web\.git'$/);
    assert.ok(l.includes(`-i ${m.p('llave')} `), 'usa la llave del servidor');
    for (const o of ['-F /dev/null', 'IdentitiesOnly=yes', 'BatchMode=yes', 'StrictHostKeyChecking=yes', 'GlobalKnownHostsFile=/dev/null', 'ConnectTimeout=20']) assert.ok(l.includes(o), o);
    assert.match(l, /UserKnownHostsFile=\S*servidor\/github-known-hosts /, 'sólo acepta las llaves de GitHub fijadas en el repositorio');
  }

  const rechaza = elegir(m.p('llave'), m.publica, {SSH_MODO: 'rechaza'}, 'git', 'ls-remote', m.publica, 'HEAD');
  assert.equal(rechaza.rc, 0, rechaza.salida); assert.match(rechaza.stdout, /^estado=anonimo_fallo_credencial pedidos_cambiados=0\n[0-9a-f]{40}\tHEAD\n$/);
  assert.equal(rechaza.ssh.length, 1, 'la probó una vez y siguió sin credencial');

  const inicio = Date.now(), cuelga = elegir(m.p('llave'), m.publica, {SSH_MODO: 'cuelga', VINTAGE_LECTURA_ESPERA: '2'});
  assert.match(cuelga.stdout, /^estado=anonimo_fallo_credencial pedidos_cambiados=0\n$/); assert.ok(Date.now() - inicio < 15000, 'si GitHub no contesta no se queda esperando');

  // Una dirección que no es de GitHub no se cambia ni se prueba.
  const otra = elegir(m.p('llave'), 'https://example.invalid/a/b.git', {VINTAGE_REPO_SSH: ''});
  assert.match(otra.stdout, /^estado=anonimo_fallo_credencial pedidos_cambiados=0\n$/); assert.deepEqual(otra.ssh, []);
  sinSecreto(sin, con, rechaza, cuelga, otra);
});

test('seguir-version.sh: sin llave lee como hoy; con llave sigue recibiendo versiones de un repositorio privado; si falla, vuelve a leer sin credencial', t => {
  const m = mundo(t);
  // servidor(DIRECCION, {llave}): un servidor recién clonado cuya dirección del repositorio es DIRECCION.
  let n = 0;
  const servidor = (direccion, {llave = false} = {}) => {
    const base = m.p('servidor' + (++n)), repo = base + '/repo', marca = base + '/estado/instalada';
    git(m.dir, 'clone', '-q', '--branch', 'servidor-aprobado', m.publica, repo); git(repo, 'remote', 'set-url', 'origin', direccion);
    if (llave) { fs.mkdirSync(base + '/etc/repo-lectura', {recursive: true}); fs.copyFileSync(m.p('llave'), base + '/etc/repo-lectura/llave'); }
    const seguir = extra => m.correr([RAIZ + 'servidor/seguir-version.sh'], {VINTAGE_REPO_SERVIDOR: repo, VINTAGE_VERSION_ARCHIVO: base + '/no-existe', VINTAGE_VERSION_LOCK: base + '/candado', VINTAGE_VERSION_MARCA: marca, VINTAGE_ETC: base + '/etc', ...extra});
    return {seguir, repo, instalada: () => m.lineas(marca)[0] ?? null, lectura: () => fs.existsSync(base + '/estado/lectura') ? fs.readFileSync(base + '/estado/lectura', 'utf8') : null};
  };
  const v1 = git(m.origen, 'rev-parse', 'servidor-aprobado');

  // Sin llave: lo de hoy, con la dirección de hoy y la misma salida.
  const hoy = servidor(m.publica), a = hoy.seguir();
  assert.equal(a.rc, 0, a.salida); assert.match(a.stdout, /^Versión aprobada nueva: [0-9a-f]+\. Se instala\.\nVersión instalada: [0-9a-f]+\.\n$/);
  assert.deepEqual([hoy.instalada(), hoy.lectura(), a.ssh], [v1, 'anonimo\n', []]);
  assert.equal(git(hoy.repo, 'remote', 'get-url', 'origin'), m.publica, 'la dirección guardada no cambia');
  // Sin llave y con el repositorio cerrado: falla, como fallaría hoy.
  const cerrado = servidor(m.privada), b = cerrado.seguir();
  assert.notEqual(b.rc, 0); assert.equal(cerrado.instalada(), null);

  // Con llave y el repositorio cerrado: lee por SSH y sigue recibiendo versiones.
  const privado = servidor(m.privada, {llave: true}), c = privado.seguir();
  assert.equal(c.rc, 0, c.salida); assert.deepEqual([privado.instalada(), privado.lectura()], [v1, 'con_credencial\n']);
  assert.equal(c.ssh.length, 2, 'la prueba de la llave y la bajada'); for (const l of c.ssh) assert.match(l, / git@github\.com git-upload-pack /);
  assert.equal(git(privado.repo, 'remote', 'get-url', 'origin'), m.privada, 'la dirección guardada no cambia: la llave se pone en cada pedido');
  git(m.origen, 'checkout', '-q', 'servidor-aprobado'); fs.writeFileSync(m.p('origen', 'nuevo'), 'x'); git(m.origen, 'add', '-A'); git(m.origen, 'commit', '-q', '-m', 'v2');
  const v2 = git(m.origen, 'rev-parse', 'HEAD'); git(m.origen, 'checkout', '-q', 'main');
  const d = privado.seguir(); assert.equal(d.rc, 0, d.salida); assert.equal(privado.instalada(), v2);

  // GitHub no acepta la llave: no corta, lee sin credencial y lo deja dicho.
  const rechazada = servidor(m.publica, {llave: true}), e = rechazada.seguir({SSH_MODO: 'rechaza'});
  assert.equal(e.rc, 0, e.salida); assert.deepEqual([rechazada.instalada(), rechazada.lectura(), e.ssh.length], [v2, 'anonimo_fallo_credencial\n', 1]);
  // La llave pasa la prueba pero la bajada se corta: se baja sin credencial en la misma vuelta.
  const cortada = servidor(m.publica, {llave: true}), f = cortada.seguir({SSH_MODO: 'se_corta'});
  assert.equal(f.rc, 0, f.salida); assert.deepEqual([cortada.instalada(), cortada.lectura(), f.ssh.length], [v2, 'anonimo_fallo_credencial\n', 2]);
  sinSecreto(a, b, c, d, e, f);
});

// correr-sbs.sh carga un módulo de Node por su ruta: en Windows eso no corre (el servidor es Linux).
test('correr-sbs.sh: sin llave corre como hoy; con llave baja el código y la lista de Hermes por SSH; si la llave falla, corre igual', {skip: process.platform === 'win32'}, t => {
  const m = mundo(t), version = m.p('instalada'); fs.writeFileSync(version, git(m.origen, 'rev-parse', 'main') + '\n');
  let n = 0;
  const sbs = (direccion, llave, extra = {}) => { const base = m.p('sbs' + (++n)), anotar = base + '-pasos';
    const r = m.correr([RAIZ + 'servidor/correr-sbs.sh', 'publicar'], {ANOTAR: anotar, VINTAGE_BASE: base, VINTAGE_VERSION_MARCA: version, VINTAGE_REPO_URL: direccion, VINTAGE_REPO_SERVIDOR: RAIZ.replace(/\/$/, ''), VINTAGE_LLAVE_REPO: llave, CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_ADMIN_API_TOKEN: 'b', IP_RISK_LISTS_TOKEN: 'c', SBS_EMAIL: 'd', SBS_PASSWORD: 'e', ...extra});
    return {...r, pasos: m.lineas(anotar), base}; };
  const BIEN = ['run publicar true', 'aviso false', 'borrar'];

  const hoy = sbs(m.publica, m.p('no-hay'));
  assert.equal(hoy.rc, 0, hoy.salida); assert.deepEqual([hoy.pasos, hoy.ssh], [BIEN, []]);
  assert.match(hoy.stdout, /^Código: [0-9a-f]+\n$/m); assert.doesNotMatch(hoy.salida, /Lectura del repositorio/, 'sin llave la salida es la de siempre');
  assert.equal(git(hoy.base + '/repo', 'remote', 'get-url', 'origin'), m.publica);
  const cerrado = sbs(m.privada, m.p('no-hay'));
  assert.notEqual(cerrado.rc, 0); assert.deepEqual(cerrado.pasos, [], 'sin llave y con el repositorio cerrado no corre, como hoy');

  const privado = sbs(m.privada, m.p('llave'));
  assert.equal(privado.rc, 0, privado.salida); assert.deepEqual(privado.pasos, BIEN);
  assert.match(privado.stdout, /^Lectura del repositorio: con_credencial\n/);
  assert.ok(privado.ssh.length >= 3, 'la prueba de la llave, la copia del código y la lista de Hermes van por SSH');
  for (const l of privado.ssh) assert.match(l, / git@github\.com git-upload-pack /);

  const rechazada = sbs(m.publica, m.p('llave'), {SSH_MODO: 'rechaza'});
  assert.equal(rechazada.rc, 0, rechazada.salida); assert.deepEqual([rechazada.pasos, rechazada.ssh.length], [BIEN, 1]);
  assert.match(rechazada.stdout, /^Lectura del repositorio: anonimo_fallo_credencial\n/);
  sinSecreto(hoy, cerrado, privado, rechazada);
  for (const r of [hoy, privado, rechazada]) assert.ok(!r.salida.includes(CLAVE));
});

test('estrenar-sbs.sh: anota en la base cómo lee el servidor, sólo cuando cambia y sólo el estado', t => {
  const m = mundo(t), p = (...x) => m.p('estreno', ...x), bin = p('bin');
  for (const d of ['etc', 'repo/servidor']) fs.mkdirSync(p(d), {recursive: true});
  m.programa(bin + '/git', `echo ${'a'.repeat(40)}`);
  // systemd-run de mentira: saltea las opciones, anota los estados y corre lo demás.
  m.programa(bin + '/systemd-run', `while [[ "$1" == -* ]]; do if [ "$1" = -p ]; then shift 2; else shift; fi; done\nif [[ "$1" == */node ]]; then echo "$4=$5 $6" >> "${p('estados')}"; [ ! -e "${p('sin-base')}" ] || exit 1; else "$@"; fi`);
  m.programa(p('correr'), 'echo \'{"estado":"token_vigente","error":null}\'');
  fs.writeFileSync(p('instalada'), 'a'.repeat(40) + '\n'); fs.writeFileSync(p('repo/servidor/encendidos'), '# nada encendido\n');
  const estrenar = () => { fs.rmSync(p('estados'), {force: true});
    const r = spawnSync('bash', [RAIZ + 'servidor/estrenar-sbs.sh'], {encoding: 'utf8', env: m.env({PATH: bin + path.delimiter + m.env().PATH, VINTAGE_REPO_SERVIDOR: p('repo'), VINTAGE_VERSION_MARCA: p('instalada'), VINTAGE_ETC: p('etc'), VINTAGE_ESTRENO: p('hecho'), VINTAGE_CORRER: p('correr')})});
    assert.equal(r.status, 0, r.stderr); return m.lineas(p('estados')); };
  const lee = x => fs.writeFileSync(p('lectura'), x + '\n');

  assert.deepEqual(estrenar(), ['sbs_keepalive=bien aaaaaaa'], 'sin dato de lectura no anota nada nuevo');
  lee('con_credencial'); assert.deepEqual(estrenar(), ['repo_lectura=con_credencial aaaaaaa']);
  assert.deepEqual(estrenar(), [], 'sin cambios no repite');
  lee('anonimo_fallo_credencial'); fs.writeFileSync(p('sin-base'), '');
  assert.deepEqual(estrenar(), ['repo_lectura=anonimo_fallo_credencial aaaaaaa']);
  fs.rmSync(p('sin-base')); assert.deepEqual(estrenar(), ['repo_lectura=anonimo_fallo_credencial aaaaaaa'], 'si la base no contestó, se vuelve a anotar');
  assert.deepEqual(estrenar(), []);
  lee('ssh-ed25519 AAAAcualquiercosa'); assert.deepEqual(estrenar(), [], 'sólo pasan los tres estados conocidos');
  lee('anonimo'); assert.deepEqual(estrenar(), ['repo_lectura=anonimo aaaaaaa']);
});

test('llave-repo.sh: crea la llave en el servidor, muestra sólo la parte pública, la prueba y la quita', t => {
  const m = mundo(t), etc = m.p('etc'), copia = m.p('copia');
  const llave = (orden, extra) => m.correr([RAIZ + 'servidor/llave-repo.sh', orden], {VINTAGE_ETC: etc, VINTAGE_LLAVE_REPO_DIR: copia, VINTAGE_USUARIO: 'publicador', VINTAGE_REPO_SERVIDOR: m.p('sin-repo'), VINTAGE_VERSION_MARCA: m.p('estado/instalada'), ...extra});
  const todo = [];
  const hace = (...a) => { const r = llave(...a); todo.push(r); return r; };

  assert.deepEqual([hace('probar').rc, hace('probar').stdout], [1, 'sin_llave\n']);
  assert.equal(hace('estado').stdout, 'llave: falta\nlectura: sin_dato\n');
  const crear = hace('crear');
  assert.equal(crear.rc, 0, crear.salida); assert.match(crear.salida, /^ssh-ed25519 [A-Za-z0-9+/]{68}\n$/, 'una línea: la parte pública, sin nada más');
  const privada = fs.readFileSync(etc + '/repo-lectura/llave', 'utf8');
  assert.match(privada, /PRIVATE KEY/); assert.equal(fs.readFileSync(copia + '/llave', 'utf8'), privada, 'la copia del usuario de los publicadores');
  assert.equal(fs.readFileSync(etc + '/repo-lectura/llave.pub', 'utf8').split(' ').slice(0, 2).join(' ') + '\n', crear.stdout);
  assert.deepEqual(m.lineas(m.p('chown')), [`-R publicador:publicador ${copia}`]);
  if (process.platform !== 'win32') for (const f of [etc + '/repo-lectura/llave', copia + '/llave']) assert.equal(fs.statSync(f).mode & 0o777, 0o600, f);
  assert.equal(hace('crear').stdout, crear.stdout, 'pedirla de nuevo no cambia la llave');

  const probar = hace('probar');
  assert.deepEqual([probar.rc, probar.stdout], [0, 'bien\n']);
  assert.equal(probar.ssh.length, 2); assert.ok(probar.ssh[0].includes(`-i ${etc}/repo-lectura/llave `), 'como root'); assert.ok(probar.ssh[1].includes(`-i ${copia}/llave `), 'como el usuario de los publicadores');
  assert.deepEqual([hace('probar', {SSH_MODO: 'rechaza'}).stdout, hace('probar', {SSH_MODO: 'se_corta'}).stdout], ['falla_root\n', 'falla_usuario\n']);
  fs.mkdirSync(m.p('estado')); fs.writeFileSync(m.p('estado/lectura'), 'con_credencial\n');
  assert.equal(hace('estado').stdout, 'llave: cargada\nlectura: con_credencial\n');

  assert.equal(hace('quitar').stdout, 'quitada\n');
  assert.ok(!fs.existsSync(etc + '/repo-lectura') && !fs.existsSync(copia), 'no queda nada de la llave');
  assert.equal(hace('estado').stdout, 'llave: falta\nlectura: con_credencial\n');
  assert.equal(hace('otra-cosa').rc, 2);
  // Nada de lo que muestra revela la parte privada, su huella ni dónde está guardada.
  const cuerpo = privada.split('\n').filter(l => l && !l.startsWith('-----'));
  for (const r of todo) { assert.doesNotMatch(r.salida, /PRIVATE KEY|SHA256:|repo-lectura/); for (const l of cuerpo) assert.ok(!r.salida.includes(l)); }
});

test('primer arranque: con el repositorio público baja como hoy; con el repositorio privado tiene con qué bajarlo con la llave', t => {
  const arranque = leerRepo('servidor/arranque.yml'), hosts = leerRepo('servidor/github-known-hosts');
  assert.ok(arranque.includes(`  - [bash, -c, "git clone -q --depth=1 --branch servidor-aprobado ${GITHUB} /opt/amadolibros-web"]\n  - [bash, -c, "bash /opt/amadolibros-web/servidor/instalar.sh > /var/log/vintage-instalar.log 2>&1"]\n`), 'los pasos del primer arranque son los de hoy');
  assert.deepEqual(hosts.trim().split('\n').map(l => l.split(' ').slice(0, 2).join(' ')), ['github.com ssh-ed25519', 'github.com ecdsa-sha2-nistp256', 'github.com ssh-rsa']);
  // El ayudante que queda en el servidor para ese caso: se lo saca del archivo y se lo corre sobre una carpeta de prueba.
  const guion = arranque.split('    content: |\n')[1].split('\nruncmd:\n')[0].split('\n').map(l => l.replace(/^ {6}/, '')).join('\n') + '\n';
  assert.deepEqual([...guion.matchAll(/^ +'(github\.com [^']+)' \\$/gm)].map(x => x[1]), hosts.trim().split('\n'), 'las mismas llaves de GitHub que servidor/github-known-hosts');
  const m = mundo(t); fs.writeFileSync(m.p('ayudante'), guion);
  const maquina = r => { for (const d of ['opt', 'var/log']) fs.mkdirSync(m.p(r, d), {recursive: true}); return (orden, extra) => m.correr([m.p('ayudante'), orden], {AMADO_RAIZ: m.p(r), ...extra}); };

  const nueva = maquina('nueva');
  assert.deepEqual([nueva('instalar').rc, nueva('instalar').stdout], [1, 'sin_llave\n']);
  const publica = nueva('llave');
  assert.equal(publica.rc, 0, publica.salida); assert.match(publica.salida, /^ssh-ed25519 [A-Za-z0-9+/]{68}\n$/);
  assert.equal(nueva('llave').stdout, publica.stdout);
  const instalar = nueva('instalar');
  assert.deepEqual([instalar.rc, instalar.stdout], [0, 'instalado\n'], instalar.salida);
  assert.equal(instalar.ssh.length, 1); assert.match(instalar.ssh[0], / git@github\.com git-upload-pack 'trexxeseba\/amadolibros-web\.git'$/);
  assert.ok(instalar.ssh[0].includes(`-i ${m.p('nueva')}/etc/vintage/repo-lectura/llave `) && instalar.ssh[0].includes('StrictHostKeyChecking=yes'));
  assert.equal(fs.readFileSync(m.p('nueva/etc/vintage/repo-lectura/github-known-hosts'), 'utf8'), hosts);
  assert.equal(git(m.p('nueva/opt/amadolibros-web'), 'remote', 'get-url', 'origin'), GITHUB, 'queda con la dirección de cualquier servidor');
  assert.equal(git(m.p('nueva/opt/amadolibros-web'), 'rev-parse', 'HEAD'), git(m.origen, 'rev-parse', 'servidor-aprobado'), 'sigue la versión aprobada, no main');
  assert.deepEqual(m.lineas(m.p('registro')), ['instala', 'systemctl enable --now vintage-version.timer']);

  const rechazada = maquina('rechazada'); rechazada('llave');
  const falla = rechazada('instalar', {SSH_MODO: 'rechaza'});
  assert.deepEqual([falla.rc, falla.stdout], [1, 'no_baja\n']); assert.ok(!fs.existsSync(m.p('rechazada/opt/amadolibros-web')), 'no deja una bajada a medias');
  const privada = fs.readFileSync(m.p('nueva/etc/vintage/repo-lectura/llave'), 'utf8').split('\n').filter(l => l && !l.startsWith('-----'));
  for (const r of [publica, instalar, falla]) { assert.doesNotMatch(r.salida, /PRIVATE KEY|SHA256:/); for (const l of privada) assert.ok(!r.salida.includes(l)); }
});

test('paso 5 de Windows, estado y guía: sólo lectura, sólo la parte pública, y nada muestra la llave', () => {
  const paso = leerRepo('servidor/windows/5-llave-repo.ps1'), estado = leerRepo('servidor/windows/3-estado.ps1'), guia = leerRepo('servidor/README.md');
  // Windows PowerShell 5 lee el archivo sin acentos seguros: fuera de los comentarios, sólo letras simples.
  for (const l of paso.split('\n')) if (!/^\s*#/.test(l)) assert.doesNotMatch(l, /[^\x00-\x7F]/, l);
  const ordenes = paso.split('\n').filter(l => !/^\s*#/.test(l)).join('\n');
  assert.match(ordenes, /gh repo deploy-key add \$nombre --repo \$repo --title \$titulo/);
  assert.doesNotMatch(ordenes, /allow-write|deploy-key add[^\n]* -w\b/, 'la llave se carga sin permiso de escritura');
  assert.match(ordenes, /if \(-not \$e\.readOnly\) \{ Cortar/, 'si figura con escritura, no sigue');
  assert.doesNotMatch(ordenes, /Write-Host[^\n]*\$(publica|r\.texto|archivo)\b|Set-Clipboard|Out-File|Set-Content|Add-Content/, 'no muestra ni guarda la llave');
  assert.match(ordenes, /Remove-Item -Force \$archivo/, 'el archivo temporal con la parte pública se borra');
  assert.doesNotMatch(ordenes, /cat |scp |Get-Content/, 'no trae nada del servidor más que la parte pública');
  assert.doesNotMatch(ordenes, /systemctl|encendido|secret put/, 'no prende ni apaga nada ni toca otras claves');
  assert.match(estado, /^echo "Lectura del repositorio: /m);
  assert.doesNotMatch(estado, /cat [^\n]*llave|ssh-keygen/, 'el estado dice si la llave está, no la muestra');
  for (const f of ['servidor/lectura-repo.sh', 'servidor/llave-repo.sh', 'servidor/arranque.yml', 'servidor/seguir-version.sh', 'servidor/correr-sbs.sh', 'servidor/estrenar-sbs.sh']) assert.doesNotMatch(leerRepo(f), /ssh-keygen -l|set -x|cat "?\$(LLAVE|K|llave)"?( |$)/m, f + ' no muestra la llave ni su huella');
  assert.match(guia, /5-llave-repo\.ps1 -Servidor/); assert.match(guia, /5-llave-repo\.ps1 -Servidor [^\n]* -Quitar/, 'la guía dice cómo volver atrás');
  assert.match(guia, /repo_lectura/);
});

// Ejecutor propio de GitHub Actions en el servidor (servidor/ejecutor.sh), con systemd, GitHub y paquete de mentira.
// Nada de esto registra un ejecutor ni toca el servidor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';

const leer = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const GUION = leer('servidor/ejecutor.sh');
const UNIDAD = leer('servidor/systemd/ejecutor-github@.service');
const TECHO = leer('servidor/systemd/ejecutor.slice');
const FLUJOS = new URL('../../.github/workflows/', import.meta.url);
const EN_PRUEBA = ['ejecutor-prueba.yml', 'indexnow.yml'];
const RUNS_ON = "runs-on: ${{ vars.EJECUTOR_PRUEBA || 'ubuntu-latest' }}";
const CODIGO = 'FICTICIO0123456789ABCDEFGHIJK';

function mundo(t, {suma = 'paquete'} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ejecutor-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const p = (...x) => path.join(dir, ...x), lineas = f => fs.existsSync(p(f)) ? fs.readFileSync(p(f), 'utf8').trim().split('\n').filter(Boolean) : [];
  for (const d of ['bin', 'etc', 'casa', 'unidades', 'repo/servidor/systemd', 'paquete/bin']) fs.mkdirSync(p(d), {recursive: true});
  const programa = (f, x) => fs.writeFileSync(f, '#!/bin/bash\n' + x + '\n', {mode: 0o755});
  programa(p('bin/id'), `case "$*" in -u) echo 0;; "-nG ejecutor") cat "${p('grupos')}";; ejecutor) [ -e "${p('usuario')}" ];; *) exit 1;; esac`);
  programa(p('bin/useradd'), `echo "$*" >> "${p('useradd')}"; touch "${p('usuario')}"`);
  programa(p('bin/systemctl'), `echo "$*" >> "${p('systemctl')}"`);
  programa(p('bin/apt-get'), `echo "$*" >> "${p('apt')}"`);
  programa(p('bin/chown'), 'exit 0');
  // Anota a nombre de quién corre y deja pasar el resto, como runuser.
  programa(p('bin/runuser'), `echo "$*" >> "${p('runuser')}"; [ "$1 $2 $3" = "-u ejecutor --" ] || exit 9; shift 3; exec "$@"`);
  programa(p('bin/curl'), `echo "$*" >> "${p('curl')}"; while [ "$1" != -o ]; do shift; done; cp "${p('paquete.tar.gz')}" "$2"`);
  // El paquete de mentira: registra como lo haría el programa de GitHub y anota qué le pasaron.
  programa(p('paquete/config.sh'), `echo "$*" >> "${p('config')}"
if [ "$1" = remove ]; then rm -f .runner; exit 0; fi
if [ -e "${p('registro-falla')}" ]; then echo "Http response code: NotFound, codigo $ACTIONS_RUNNER_INPUT_TOKEN"; exit 1; fi
printf '%s' "$ACTIONS_RUNNER_INPUT_TOKEN" > "${p('codigo-usado')}"; touch .runner`);
  programa(p('paquete/run.sh'), 'exit 0');
  programa(p('paquete/bin/installdependencies.sh'), `echo dependencias >> "${p('apt')}"`);
  assert.equal(spawnSync('tar', ['-czf', p('paquete.tar.gz'), '-C', p('paquete'), '.']).status, 0);
  fs.writeFileSync(p('grupos'), 'ejecutor\n');
  fs.writeFileSync(p('unidades/ejecutor-github@.service'), UNIDAD); fs.writeFileSync(p('repo/servidor/systemd/ejecutor.slice'), TECHO);
  // La suma fija del guion es la del paquete oficial. Para el camino completo se ensaya una copia con la suma del paquete de mentira.
  const sumas = {paquete: crypto.createHash('sha256').update(fs.readFileSync(p('paquete.tar.gz'))).digest('hex'), oficial: null, vacia: ''};
  const guion = sumas[suma] === null ? GUION : GUION.replace(/^RUNNER_SHA256=.*$/m, 'RUNNER_SHA256=' + sumas[suma]);
  fs.writeFileSync(p('ejecutor.sh'), guion);
  const lista = (...x) => fs.writeFileSync(p('repo/servidor/encendidos'), ['# nota: ejecutor', ...x, ''].join('\n'));
  lista('sbs', 'vigia', 'ejecutor');
  const instancias = n => fs.writeFileSync(p('repo/servidor/ejecutor-instancias'), n + '\n');
  const marcas = () => fs.readdirSync(p('etc')).filter(f => f.startsWith('encendido'));
  const correr = (orden, input = '') => {
    const r = spawnSync('bash', [p('ejecutor.sh'), orden], {input, encoding: 'utf8', env: {PATH: p('bin') + ':' + process.env.PATH, VINTAGE_REPO_SERVIDOR: p('repo'), EJECUTOR_ETC: p('etc'), EJECUTOR_CASA: p('casa'), EJECUTOR_UNIDADES: p('unidades')}});
    return {rc: r.status, dice: r.stdout.trim(), error: r.stderr};
  };
  const quieto = () => assert.deepEqual([lineas('curl'), lineas('useradd'), lineas('config'), lineas('systemctl'), marcas()], [[], [], [], [], []]);
  return {p, lineas, lista, instancias, marcas, correr, quieto};
}

test('nace apagado: la lista del repositorio no lo pide, el servicio no arranca solo y el instalador sólo llama a "seguir"', t => {
  assert.doesNotMatch(leer('servidor/encendidos'), /^ejecutor$/m, 'encenderlo es un cambio aparte, con la línea en servidor/encendidos');
  assert.match(UNIDAD, /^ConditionPathExists=\/etc\/ejecutor\/encendido-%i$/m);
  const instalar = leer('servidor/instalar.sh');
  assert.match(instalar, /^bash "\$AQUI\/ejecutor\.sh" seguir \|\| echo /m, 'una falla del ejecutor no frena la instalación de los publicadores');
  assert.doesNotMatch(instalar, /systemctl (enable|start|restart)[^\n]*ejecutor|useradd[^\n]*ejecutor|actions-runner/);
  const m = mundo(t); m.lista('sbs', 'vigia');
  assert.deepEqual(m.correr('seguir'), {rc: 0, dice: '', error: ''}); m.quieto();
});

test('sin la línea en encendidos o sin el código no instala nada', t => {
  const m = mundo(t);
  assert.deepEqual(m.correr('seguir'), {rc: 0, dice: 'pedido_sin_codigo', error: ''}); m.quieto();
  assert.equal(m.correr('listo').dice, 'listo');
  m.lista('sbs', '#ejecutor', 'ejecutor-no');
  assert.deepEqual(m.correr('listo'), {rc: 1, dice: 'no_pedido', error: ''});
  assert.deepEqual(m.correr('recibir', CODIGO), {rc: 1, dice: 'no_pedido', error: ''}); m.quieto();
  assert.deepEqual(fs.readdirSync(m.p('etc')), [], 'un código que llega sin estar pedido no se guarda');
  m.lista('ejecutor');
  for (const mal of ['', 'corto', 'con espacio y mas letras de las que hacen falta!', CODIGO + '\n$(reboot)']) assert.deepEqual(m.correr('recibir', mal), {rc: 1, dice: 'codigo_mal_recibido', error: ''}, mal);
  m.quieto(); assert.deepEqual(fs.readdirSync(m.p('etc')), []);
});

test('si el paquete bajado no tiene la suma fijada, se niega y no queda nada instalado ni encendido', t => {
  assert.match(GUION, /^RUNNER_VERSION=\d+\.\d+\.\d+$/m); assert.match(GUION, /^RUNNER_SHA256=[0-9a-f]{64}$/m);
  assert.match(GUION, /https:\/\/github\.com\/actions\/runner\/releases\/download\/v\$RUNNER_VERSION\/actions-runner-linux-x64-\$RUNNER_VERSION\.tar\.gz/);
  for (const [suma, dice] of [['oficial', 'suma_incorrecta'], ['vacia', 'sin_suma']]) {
    const m = mundo(t, {suma});
    assert.deepEqual(m.correr('recibir', CODIGO), {rc: 1, dice, error: ''});
    assert.deepEqual([m.lineas('config'), m.lineas('systemctl').filter(l => /enable/.test(l)), m.marcas(), fs.existsSync(m.p('casa/runner-1/config.sh'))], [[], [], [], false]);
    assert.deepEqual(fs.readdirSync(m.p('etc')), [], 'el código no queda guardado');
  }
});

test('con la línea y el código: instala, registra con la etiqueta propia y enciende; el código se usa una vez y no va por argumentos', t => {
  const m = mundo(t);
  assert.deepEqual(m.correr('recibir', CODIGO + '\r\n'), {rc: 0, dice: 'encendido', error: ''});
  assert.equal(m.lineas('curl').length, 1);
  assert.deepEqual(m.lineas('config'), ['--unattended --url https://github.com/trexxeseba/amadolibros-web --name amado-servidor-1 --labels amado-servidor --no-default-labels --work _work --replace']);
  assert.equal(fs.readFileSync(m.p('codigo-usado'), 'utf8'), CODIGO, 'llega por el ambiente, sin el salto de Windows');
  for (const f of ['config', 'runuser', 'curl', 'systemctl']) assert.doesNotMatch(m.lineas(f).join('\n'), new RegExp(CODIGO), f);
  assert.ok(m.lineas('runuser').length && m.lineas('runuser').every(l => l.startsWith('-u ejecutor -- ')), 'el programa de GitHub nunca corre como root');
  assert.deepEqual(m.lineas('systemctl'), ['daemon-reload', 'disable --now ejecutor-github@1.service', 'enable --now ejecutor-github@1.service']);
  assert.equal(fs.readFileSync(m.p('unidades/ejecutor.slice'), 'utf8'), TECHO, 'el techo común queda instalado');
  assert.deepEqual(fs.readdirSync(m.p('etc')), ['encendido-1'], 'el código no queda guardado');
  assert.deepEqual(m.lineas('useradd'), ['--system --no-create-home --home-dir ' + m.p('casa') + ' --shell /usr/sbin/nologin ejecutor']);
  // Otra versión aprobada: sigue encendido, sin bajar ni registrar de nuevo.
  assert.equal(m.correr('seguir').dice, 'encendido'); assert.equal(m.lineas('curl').length, 1); assert.equal(m.lineas('config').length, 1);
  // Se saca la línea: se apaga y se borra el registro de la máquina.
  m.lista('sbs', 'vigia');
  assert.deepEqual(m.correr('seguir'), {rc: 0, dice: 'apagado', error: ''});
  assert.equal(m.lineas('systemctl').at(-1), 'disable --now ejecutor-github@1.service'); assert.equal(m.lineas('config').at(-1), 'remove --local');
  assert.deepEqual([m.marcas(), fs.existsSync(m.p('casa/runner-1/.runner'))], [[], false]);
  assert.deepEqual(m.correr('seguir'), {rc: 0, dice: 'apagado', error: ''}); assert.equal(m.lineas('config').length, 2, 'ya no hay registro que borrar');
  // Volver a poner la línea no lo enciende: hace falta un código nuevo.
  m.lista('ejecutor'); assert.equal(m.correr('seguir').dice, 'pedido_sin_codigo'); assert.equal(m.lineas('config').length, 2);
});

test('el botón de apagado funciona aunque la línea siga en la lista, y después no se enciende solo', t => {
  const m = mundo(t); assert.equal(m.correr('recibir', CODIGO).dice, 'encendido');
  assert.deepEqual(m.correr('apagar'), {rc: 0, dice: 'apagado', error: ''});
  assert.deepEqual([m.marcas(), fs.existsSync(m.p('casa/runner-1/.runner'))], [[], false]);
  assert.equal(m.correr('seguir').dice, 'pedido_sin_codigo'); assert.equal(m.lineas('systemctl').at(-1), 'disable --now ejecutor-github@1.service');
});

test('un código vencido se descarta, y si GitHub rechaza el registro no enciende ni muestra el código', t => {
  const m = mundo(t), viejo = Date.now() / 1000 - 3400;
  fs.writeFileSync(m.p('etc/codigo'), CODIGO); fs.utimesSync(m.p('etc/codigo'), viejo, viejo);
  assert.deepEqual(m.correr('seguir'), {rc: 1, dice: 'codigo_vencido', error: ''}); m.quieto(); assert.deepEqual(fs.readdirSync(m.p('etc')), []);
  fs.writeFileSync(m.p('registro-falla'), '');
  const r = m.correr('recibir', CODIGO);
  assert.deepEqual([r.rc, r.dice], [1, 'registro_fallo']); assert.match(r.error, /NotFound, codigo \(codigo\)/); assert.doesNotMatch(r.error + r.dice, new RegExp(CODIGO));
  assert.deepEqual(fs.readdirSync(m.p('etc')), []); assert.doesNotMatch(m.lineas('systemctl').join('\n'), /enable/);
});

test('usuario aislado: no es el de los publicadores ni el del lector, no tiene sudo y no ve sus claves', t => {
  const unidades = fs.readdirSync(new URL('../../servidor/systemd/', import.meta.url)).filter(f => f.endsWith('.service'));
  const usuario = f => (leer('servidor/systemd/' + f).match(/^User=(.+)$/m) || [])[1];
  assert.equal(usuario('ejecutor-github@.service'), 'ejecutor');
  for (const f of unidades) if (f !== 'ejecutor-github@.service') assert.notEqual(usuario(f), 'ejecutor', f);
  assert.deepEqual([usuario('vintage-sbs.service'), usuario('vintage-vigia.service'), usuario('vintage-librerias.service')], ['vintage', 'vintage', 'librerias']);
  assert.doesNotMatch(UNIDAD.replace(/^#.*$/gm, ''), /EnvironmentFile|LoadCredential|\.secret|SupplementaryGroups|AmbientCapabilities/,'no recibe ninguna clave del servidor');
  for (const linea of ['Group=ejecutor', 'NoNewPrivileges=yes', 'RestrictSUIDSGID=yes', 'ProtectSystem=strict', 'ProtectHome=yes', 'PrivateTmp=yes', 'ReadWritePaths=/var/lib/ejecutor/runner-%i', 'Slice=ejecutor.slice']) assert.ok(UNIDAD.split('\n').includes(linea), linea);
  assert.equal(UNIDAD.match(/^ReadWritePaths=/gm).length, 1, 'escribe sólo en su carpeta de trabajo');
  const vedado = UNIDAD.match(/^InaccessiblePaths=(.+)$/m)[1].split(' ');
  for (const d of ['-/etc/vintage', '-/var/lib/vintage']) assert.ok(vedado.includes(d), d);
  // Las carpetas de los publicadores siguen cerradas para cualquier otro usuario.
  const instalar = leer('servidor/instalar.sh');
  assert.match(instalar, /install -d -m 700 -o root -g root \/etc\/vintage\n/); assert.match(instalar, /install -d -m 750 -o vintage -g vintage \/var\/lib\/vintage /);
  assert.match(GUION, /useradd --system --no-create-home --home-dir "\$CASA" --shell \/usr\/sbin\/nologin "\$USUARIO"/);
  assert.doesNotMatch(leer('servidor/instalar.sh'), /sudoers|usermod|visudo/, 'nadie recibe sudo en la instalación');
  assert.doesNotMatch(GUION.replace(/^\s*#.*$/gm, ''), /sudo|usermod|gpasswd|adduser|--groups|-G |vintage\.secret|\/etc\/vintage|RUNNER_ALLOW_RUNASROOT/);
  assert.doesNotMatch(GUION, /\.\/config\.sh[^\n]*--token|--token "\$/, 'el código no va por argumentos');
  // Si alguien lo sumó a otro grupo, no se registra.
  const m = mundo(t); fs.writeFileSync(m.p('grupos'), 'ejecutor sudo\n');
  assert.deepEqual(m.correr('recibir', CODIGO), {rc: 1, dice: 'usuario_con_permisos_de_mas', error: ''}); assert.deepEqual(m.lineas('config'), []);
});

test('los publicadores tienen prioridad: un solo techo de memoria y de procesador para todas las instancias juntas', () => {
  const valor = (k, texto = TECHO) => (texto.match(new RegExp('^' + k + '=(.+)$', 'm')) || [])[1];
  assert.ok(parseInt(valor('MemoryMax'), 10) <= 1536 && /M$/.test(valor('MemoryMax')), 'menos de la mitad de los 4 GB');
  assert.ok(parseInt(valor('CPUQuota'), 10) <= 100, 'un núcleo de los dos'); assert.ok(Number(valor('CPUWeight')) < 100, 'el peso normal es 100');
  assert.ok(Number(valor('Nice', UNIDAD)) > 0); assert.ok(Number(valor('TasksMax', UNIDAD)) > 0);
  assert.doesNotMatch(UNIDAD, /^(MemoryMax|CPUQuota)=/m, 'el techo no se multiplica por instancia');
});

test('la cantidad de instancias sale de servidor/ejecutor-instancias: una por defecto, se suman con código y se sacan sin él', t => {
  assert.equal(leer('servidor/ejecutor-instancias').trim(), '1');
  const m = mundo(t); m.instancias(2);
  assert.equal(m.correr('recibir', CODIGO).dice, 'encendido');
  assert.equal(m.lineas('curl').length, 1, 'el paquete se baja una vez');
  assert.deepEqual(m.lineas('config').map(l => l.match(/--name (\S+) --labels (\S+)/).slice(1)), [['amado-servidor-1', 'amado-servidor'], ['amado-servidor-2', 'amado-servidor']]);
  assert.deepEqual(m.marcas(), ['encendido-1', 'encendido-2']);
  // Se baja a una: la segunda se apaga, la primera sigue sin tocarse.
  m.instancias(1); assert.equal(m.correr('seguir').dice, 'encendido');
  assert.deepEqual([m.marcas(), fs.existsSync(m.p('casa/runner-1/.runner')), fs.existsSync(m.p('casa/runner-2/.runner'))], [['encendido-1'], true, false]);
  assert.ok(m.lineas('systemctl').includes('disable --now ejecutor-github@2.service'));
  // Se sube de nuevo: sin código nuevo no se registra nada.
  m.instancias(2); assert.equal(m.correr('seguir').dice, 'pedido_sin_codigo'); assert.deepEqual(m.marcas(), ['encendido-1']);
  assert.equal(m.correr('recibir', CODIGO).dice, 'encendido'); assert.deepEqual(m.marcas(), ['encendido-1', 'encendido-2']);
  assert.equal(m.lineas('config').filter(l => l.includes('--name amado-servidor-1 ')).length, 1, 'la que ya estaba no se vuelve a registrar');
  // Un número fuera de 1 a 4 vale 1.
  for (const raro of ['0', '40', 'muchas', '']) { m.instancias(raro); assert.equal(m.correr('estado').dice.split('\n')[0], 'pedido=si instancias=1', raro); }
});

test('la prueba: dos tareas livianas usan ubuntu-latest si la variable no está, y ningún otro workflow cambió de máquina', () => {
  const archivos = fs.readdirSync(FLUJOS).filter(f => /\.ya?ml$/.test(f));
  for (const f of archivos) {
    const y = fs.readFileSync(new URL(f, FLUJOS), 'utf8'), maquinas = y.split('\n').filter(l => /^\s*runs-on:/.test(l)).map(l => l.trim());
    if (EN_PRUEBA.includes(f)) {
      assert.deepEqual(maquinas, [RUNS_ON], f);
      assert.doesNotMatch(y, /pull_request|secrets\.|github\.token|GITHUB_TOKEN/, f + ': sin PR de terceros y sin claves');
      assert.match(y, /^permissions:\n {2}contents: read\n\n/m, f + ': sólo lee el repositorio');
      assert.match(y, /^ {2}schedule:$/m, f); assert.match(y, /^ {2}workflow_dispatch:/m, f);
      continue;
    }
    for (const l of maquinas) assert.match(l, /^runs-on: (ubuntu-latest|windows-latest)$/, f);
    assert.doesNotMatch(y, /EJECUTOR_PRUEBA|self-hosted|amado-servidor/, f);
  }
  for (const f of EN_PRUEBA) assert.ok(archivos.includes(f), f);
  // La tarea de medida no gasta minutos de GitHub mientras la variable no exista.
  assert.match(fs.readFileSync(new URL('ejecutor-prueba.yml', FLUJOS), 'utf8'), /^ {4}if: github\.event_name == 'workflow_dispatch' \|\| vars\.EJECUTOR_PRUEBA != ''$/m);
  // Las alarmas y lo que cuida la cuenta siguen fuera del servidor.
  for (const f of ['vintage-latido.yml', 'vintage-vigia.yml', 'guardian.yml']) assert.ok(!EN_PRUEBA.includes(f));
});

test('el paso de Windows no muestra ni guarda el código, y con el repositorio público no registra', () => {
  const ps = leer('servidor/windows/6-ejecutor-github.ps1');
  for (const l of ps.split('\n')) if (!/^\s*#/.test(l)) assert.doesNotMatch(l, /[^\x00-\x7F]/, l);
  assert.match(ps, /StrictHostKeyChecking=yes/);
  assert.doesNotMatch(ps, /\b(Write-Host|Write-Output|echo)[^\n]*\$pase|Set-Content|Out-File|Set-Clipboard|Add-Content/);
  assert.match(ps, /\$r = Servidor 'recibir' "\$\(\$pase\.token\)"/, 'al servidor va por la entrada del comando');
  assert.match(ps, /if \(\$datos\.private -ne \$true -and -not \$RepoPublico\) \{ Cortar /);
  assert.ok(ps.indexOf('$datos.private') < ps.indexOf('registration-token'), 'primero mira si es privado, después pide el código');
});

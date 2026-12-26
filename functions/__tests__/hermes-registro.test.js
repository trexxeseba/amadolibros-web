// El publicador de Hermes/Arnoia/librerías no corre ni guarda si no pudo leer el registro de lo ya publicado (24/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const yml = readFileSync(new URL('../../.github/workflows/hermes-publicar.yml', import.meta.url), 'utf8');
const paso = n => yml.slice(yml.indexOf(`- name: ${n}`), yml.indexOf('- name:', yml.indexOf(`- name: ${n}`) + 10));
test('sin registro no se publica, y un registro no leído no pisa el bueno', () => {
    const traer = paso('Traer lo guardado'), guardar = paso('Guardar lo publicado');
    assert.match(traer, /publicadas-vintage\.json > "\$RUNNER_TEMP\/datos\/p\.tmp" && node -e 'JSON\.parse[^\n]+\|\| \{ echo "::error::[^\n]+exit 1; \}/, 'registro ilegible: corta');
    assert.match(traer, /elif \[ "\$rc" = 2 \]; then\n(\s+#[^\n]+\n)*\s+echo "::error::La rama hermes-datos no existe[^\n]+exit 1/, 'rama borrada: corta, no arranca con registro vacío');
    assert.match(traer, /\n\s+else\n\s+echo "::error::GitHub no contestó[^\n]+exit 1\n\s+fi/, 'GitHub sin respuesta: corta');
    assert.ok(traer.trimEnd().endsWith('touch "$RUNNER_TEMP/registro-leido"'));
    assert.ok(guardar.indexOf('[ -f "$RUNNER_TEMP/registro-leido" ] || {') < guardar.indexOf('git push') && guardar.includes('exit 0; }'));
});

// El vigía de denuncias tiene que rendirse antes de que GitHub corte su tarea, para llegar a anotar la falla (24/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ESPERA_PERMISO_MS } from '../../scripts/vintage-cloud/vigia-pi.mjs';

test('la espera del permiso deja margen de sobra antes del corte de la tarea', () => {
    const yml = readFileSync(new URL('../../.github/workflows/vintage-vigia.yml', import.meta.url), 'utf8');
    const corte = Number(yml.match(/timeout-minutes:\s*(\d+)/)[1]) * 60000;
    assert.ok(ESPERA_PERMISO_MS <= corte / 2, `espera ${ESPERA_PERMISO_MS} ms, corte ${corte} ms`);
    assert.match(readFileSync(new URL('../../scripts/vintage-cloud/vigia-pi.mjs', import.meta.url), 'utf8'), /fuenteTokenD1\(CUENTAS\.vintage,\{esperaMaxMs:ESPERA_PERMISO_MS\}\)/);
});

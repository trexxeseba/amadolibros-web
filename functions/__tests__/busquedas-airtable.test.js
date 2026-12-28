import assert from 'node:assert/strict';
import test from 'node:test';

import { cruzar, filasPedidos, leerPedidos, sqlRespondidas, yaRespondida } from '../../scripts/ops/busquedas-airtable.mjs';
import { buildPendingEmail } from '../../scripts/ops/busquedas-pendientes.mjs';

const pedir = (id, query, tel = '099 123 456') => ({ id, query, public_code: `PL-${id}`, contact_name: 'Cliente', contact_type: 'whatsapp', contact_value: tel, created_at: '2026-12-20T15:00:00.000Z' });
const fila = (titulo, estado, tel = '59899123456', extra = {}) => ({ fields: { 'Título': titulo, Estado: estado, Canal: 'WhatsApp', 'Fecha consulta': '2026-12-21T10:00:00.000Z', 'Teléfono del cliente': tel, ...extra } });
const cruce = (busqueda, ...filas) => {
    const { respondidas, enAirtable } = cruzar([busqueda], filasPedidos(filas));
    return respondidas.length ? 'respondida' : enAirtable.size ? 'en airtable' : 'pendiente';
};

test('se cierra la que ya se respondió y sigue pendiente la que falta', () => {
    const a = pedir('a', 'El faro del norte — Ana Prueba (2014)');
    assert.equal(cruce(a, fila('El faro del norte, de Ana Prueba', 'PASADO AL CLIENTE')), 'respondida');
    assert.equal(cruce(a, fila('El faro del norte, de Ana Prueba', 'consulta nueva gpt')), 'en airtable');
    assert.equal(cruce(a), 'pendiente');
    for (const estado of ['no_quiere', 'LO QUIERE ESPERO SEÑA ', 'LO QUIERE !!!!', 'señado', 'ESPERANDO ']) assert.ok(yaRespondida(estado), estado);
    for (const estado of ['', 'consulta_nueva', 'CONSULTADO SEBA', 'cotizado', 'RECOTIZAR', 'un estado nuevo']) assert.ok(!yaRespondida(estado), estado);
});

test('otro cliente, otro libro, Vintage o una consulta vieja no cierran nada', () => {
    const a = pedir('a', 'El faro del norte — Ana Prueba (2014)');
    const titulo = 'El faro del norte, de Ana Prueba';
    assert.equal(cruce(a, fila(titulo, 'PASADO AL CLIENTE', '59898000111')), 'pendiente');
    assert.equal(cruce(a, fila('Cocina casera, de Juan Ejemplo', 'PASADO AL CLIENTE')), 'pendiente');
    assert.equal(cruce(a, fila(titulo, 'entregado', '59899123456', { Canal: 'VINTAGE' })), 'pendiente');
    assert.equal(cruce(a, fila(titulo, 'entregado', '59899123456', { 'Fecha consulta': '2026-12-10T10:00:00.000Z' })), 'pendiente');
});

test('mismo teléfono acepta el título escrito distinto; sin teléfono exige el título', () => {
    const a = pedir('a', 'El faro de emanuelle Pruebas');
    assert.equal(cruce(a, fila('El faro, de Emmanuel Pruebas', 'entregado')), 'respondida');
    assert.equal(cruce(a, fila('El faro, de Emmanuel Pruebas', 'entregado', '')), 'pendiente');
    assert.equal(cruce(a, fila('El faro, de Emanuelle Pruebas', 'entregado', '')), 'respondida');
});

test('el correo no repite el mismo pedido y avisa si Airtable falló', () => {
    const rows = [pedir('a', 'Libro Uno'), pedir('b', 'Libro Uno'), pedir('c', 'Libro Dos')];
    const mail = buildPendingEmail(rows, new Date('2026-12-21T12:00:00.000Z'), { enAirtable: new Set(['c']), aviso: 'Sin Airtable.' });
    assert.equal(mail.subject, 'Búsquedas sin responder: 2');
    assert.equal(mail.text.match(/falta pasarle la respuesta/g).length, 1);
    assert.match(mail.html, /Sin Airtable\./);
});

test('la marca solo toca ids válidos y pedidos abiertos', () => {
    const id = '11111111-2222-4333-8444-555555555555';
    assert.match(sqlRespondidas([id]), /status IN \('received','in_progress'\) AND id IN \('11111111/);
    assert.throws(() => sqlRespondidas(["x' OR 1=1"]));
    assert.throws(() => sqlRespondidas([]));
});

test('lee todas las páginas de Airtable y corta si responde mal', async () => {
    const paginas = [{ records: [fila('Uno', 'cotizado')], offset: 'x' }, { records: [fila('Dos', 'cotizado')] }];
    const pedidos = await leerPedidos({ token: 't', desde: '2026-12-10', fetchImpl: async () => Response.json(paginas.shift()) });
    assert.equal(pedidos.length, 2);
    await assert.rejects(leerPedidos({ token: 't', desde: '2026-12-10', fetchImpl: async () => new Response('', { status: 403 }) }), /HTTP 403/);
});

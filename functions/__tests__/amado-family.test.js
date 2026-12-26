import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { amadoFamilyHtml } from '../../shared/amado-family.js';
import { siteHeaderHtml } from '../_shared/site-header.js';

test('la franja une las dos marcas y marca Amado Libros como la actual', () => {
  const html = amadoFamilyHtml({ current: 'libros' });
  assert.match(html, /<a href="https:\/\/www\.amadolibros\.com\/" aria-current="page">Amado Libros/);
  assert.match(html, /<a href="https:\/\/amadovintage\.com\/">Amado Vintage/);
  const nav = html.slice(html.indexOf('<nav'));
  assert.equal((nav.match(/aria-current/g) || []).length, 1);
});

test('la franja va antes del encabezado fijo en todas las plantillas', () => {
  assert.match(siteHeaderHtml(), /^<style>[\s\S]*<nav class="amado-family"[\s\S]*<\/nav><header class="site-header">/);
  for (const file of ['Header.astro', 'HomeV2Header.astro']) {
    const src = readFileSync(`astro-front/src/components/${file}`, 'utf8');
    assert.match(src, /amadoFamilyHtml\(\{ current: 'libros' \}\)/, file);
  }
});

test('entre las dos marcas van los dos gatitos de la mano, como dibujo decorativo', () => {
  const html = amadoFamilyHtml({ current: 'libros' });
  const nav = html.slice(html.indexOf('<nav'));
  assert.equal((nav.match(/<svg class="amado-family-cats"/g) || []).length, 1);
  assert.match(nav, /<svg class="amado-family-cats"[^>]*aria-hidden="true"/);
  assert.ok(nav.indexOf('Amado Libros<') < nav.indexOf('<svg') && nav.indexOf('<svg') < nav.indexOf('Amado Vintage<'));
});

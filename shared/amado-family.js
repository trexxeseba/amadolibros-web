/**
 * Franja "Familia Amado": une Amado Libros y Amado Vintage arriba de todo,
 * como las marcas hermanas que comparten una barra (Gap, Old Navy...).
 * Va antes del encabezado y no es fija: al bajar se va con el scroll.
 * La misma franja, con la otra marca marcada, vive en amadovintage-web.
 */

export const AMADO_FAMILY = Object.freeze([
  { id: 'libros', name: 'Amado Libros', hint: 'Librería', href: 'https://www.amadolibros.com/' },
  { id: 'vintage', name: 'Amado Vintage', hint: 'Antigüedades y colección', href: 'https://amadovintage.com/' },
]);

const CSS = `.amado-family{display:flex;align-items:center;justify-content:center;gap:.25rem;min-height:30px;padding:0 .75rem;background:#f3ebe0;border-bottom:1px solid #e3d6c5;font:600 .72rem/1 'Inter',system-ui,-apple-system,"Segoe UI",sans-serif;color:#5b4f45}
.amado-family-label{margin-right:.35rem;color:#8a7b6d;font-weight:600;letter-spacing:.04em;text-transform:uppercase;font-size:.62rem}
.amado-family a{display:inline-flex;align-items:center;gap:.35rem;min-height:30px;padding:0 .7rem;color:#5b4f45;text-decoration:none;border-bottom:2px solid transparent;transition:color .15s ease,border-color .15s ease}
.amado-family a:hover{color:#b4442a}
.amado-family a[aria-current="page"]{color:#1b1714;font-weight:800;border-bottom-color:#b4442a}
.amado-family a small{font-weight:500;color:#8a7b6d;font-size:.68rem}
.amado-family a:not([aria-current]) small::after{content:' \\2192'}
.amado-family-sep{width:1px;height:12px;background:#d4c5b2}
.amado-family a:focus-visible{outline:2px solid #b4442a;outline-offset:-2px}
@media (max-width:560px){.amado-family-label{display:none}.amado-family a{padding:0 .5rem}.amado-family a small{display:none}.amado-family a:not([aria-current])::after{content:' \\2192'}}`;

export function amadoFamilyHtml({ current = 'libros' } = {}) {
  const links = AMADO_FAMILY.map(brand => {
    const isCurrent = brand.id === current;
    return `<a href="${brand.href}"${isCurrent ? ' aria-current="page"' : ''}>${brand.name}<small>${brand.hint}</small></a>`;
  }).join('<span class="amado-family-sep" aria-hidden="true"></span>');
  return `<style>${CSS}</style><nav class="amado-family" aria-label="Marcas de la familia Amado"><span class="amado-family-label">Familia Amado</span>${links}</nav>`;
}

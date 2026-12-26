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

// Los dos gatos de la familia, de la mano: el negro del logo de Amado Libros,
// con su libro, y Nicanor, el verde de anteojos de Amado Vintage, con su
// reloj de bolsillo. Cada uno queda del lado de su tienda.
const INK = '#1b1714';
const GREEN = '#1f4434';

const catBody = color => `<path d="M-9 33C-13 43-13 53-11 61a2.4 2.4 0 0 0 2.4 2H-2.4a2 2 0 0 0 2-2v-3h.8v3a2 2 0 0 0 2 2H8.600a2.4 2.4 0 0 0 2.4-2C13 53 13 43 9 33Z" fill="${color}"/>`;
const catHead = (color, inner) => `<path d="M-15 21-16.5 2.500Q-16.4 1-15 1.800L-5 9.500Q0 8.3 5 9.500L15 1.800Q16.4 1 16.5 2.500L15 21l4 1.5-3.6 1.7 2.6 3-4.3-.2C11 33.5 6 36 0 36S-11 33.5-13.7 27l-4.3.2 2.6-3-3.6-1.700Z" fill="${color}"/><path d="M-13.6 13-14 6l5.2 4.200ZM13.6 13 14 6 8.8 10.200Z" fill="${inner}"/>`;
const CAT_FACE = `<ellipse cx="-6.3" cy="21.5" rx="4.5" ry="4.3" fill="#fff"/><ellipse cx="6.3" cy="21.5" rx="4.5" ry="4.3" fill="#fff"/><circle cx="-5.3" cy="21.8" r="2.5" fill="#15110f"/><circle cx="5.3" cy="21.8" r="2.5" fill="#15110f"/><circle cx="-4.5" cy="20.9" r=".9" fill="#fff"/><circle cx="6.1" cy="20.9" r=".9" fill="#fff"/><path d="M-1.5 27h3L0 28.800Z" fill="#f4a789"/><path d="M-2.6 30.200Q-1.2 31.4 0 29.8 1.2 31.4 2.6 30.2" fill="none" stroke="#f7e4d6" stroke-width=".9" stroke-linecap="round"/>`;

export const AMADO_FAMILY_CATS = `<svg class="amado-family-cats" viewBox="0 0 124 64" width="124" height="64" aria-hidden="true" focusable="false">`
  + `<g fill="none" stroke-linecap="round" stroke-width="4.2"><path d="M28 57C14 62 5 55 8 45c1-3.5 4-4 5-2" stroke="${INK}"/><path d="M96 57c14 5 23-2 20-12-1-3.5-4-4-5-2" stroke="${GREEN}"/></g>`
  + `<g transform="translate(37)">${catBody(INK)}${catHead(INK, '#f4a789')}${CAT_FACE}</g>`
  + `<g transform="translate(87)">${catBody(GREEN)}${catHead(GREEN, '#d9a493')}${CAT_FACE}<g fill="none" stroke="#a4532f" stroke-width="1.5"><circle cx="-6.3" cy="21.5" r="5.5"/><circle cx="6.3" cy="21.5" r="5.5"/><path d="M-1 20.600Q0 19.8 1 20.600M-11.7 20.5-15 19.500M11.7 20.5 15 19.5"/></g></g>`
  + `<g><path d="M20 41.5 31 39v14l-11 2.500Z" fill="#f4a789" stroke="#fff6ec" stroke-width="1"/><path d="M23 44.4 28.5 43.200M23 47.4 28.5 46.2" stroke="#b4442a" stroke-width="1" stroke-linecap="round"/><path d="M30 38Q25 42 27 49" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/></g>`
  + `<g><path d="M94 38Q100 41 100 46" fill="none" stroke="${GREEN}" stroke-width="4.6" stroke-linecap="round"/><path d="M100 47v4" stroke="#a4532f" stroke-width="1.2"/><circle cx="100" cy="55" r="4.4" fill="#fff6ec" stroke="#a4532f" stroke-width="1.5"/><path d="M100 52.800V55l1.6 1" fill="none" stroke="${INK}" stroke-width=".9" stroke-linecap="round"/></g>`
  + `<g fill="none" stroke-linecap="round"><path d="M44 39Q52 41 61 48" stroke="${INK}" stroke-width="5"/><path d="M80 39Q72 41 63 48" stroke="${GREEN}" stroke-width="5"/></g><circle cx="60.4" cy="48.3" r="3.7" fill="${INK}"/><circle cx="64.2" cy="48.3" r="3.7" fill="${GREEN}" stroke="#ffe1cd" stroke-width=".8"/></svg>`;

// Cada tienda es un botón lleno, del color de su gato, y la mitad del dibujo
// que le toca (::before) también lleva a ella: tocar el gatito funciona igual.
const CSS = `.amado-family{position:relative;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:0 .9rem;padding:.4rem .9rem 0;background:#ffe1cd;border-bottom:1px solid #f0bfa3;font:700 1.05rem/1.15 'Inter',system-ui,-apple-system,"Segoe UI",sans-serif;color:#1b1714}
.amado-family-cats{display:block;grid-column:2;grid-row:1;width:120px;height:62px}
.amado-family-label{position:absolute;left:1.2rem;color:#8f3520;font:700 1.6rem/1 'Playfair Display',Georgia,serif}
.amado-family a{--c:#b4442a;--d:#7d2c19;position:relative;display:inline-flex;flex-direction:column;justify-content:center;gap:.2rem;box-sizing:border-box;min-height:48px;margin-bottom:.4rem;padding:.35rem 1.1rem;border-radius:12px;background:var(--c);box-shadow:0 3px 0 var(--d);color:#fff;text-decoration:none;transition:transform .15s ease,box-shadow .15s ease,filter .15s ease}
.amado-family a:last-of-type{--c:#1f4434;--d:#0f261c}
.amado-family a:first-of-type{grid-column:1;grid-row:1;justify-self:end;align-items:flex-end;text-align:right}
.amado-family a:last-of-type{grid-column:3;grid-row:1;justify-self:start}
.amado-family a::before{content:'';position:absolute;top:-.4rem;bottom:-.4rem;width:calc(60px + .9rem)}
.amado-family a:first-of-type::before{left:100%}
.amado-family a:last-of-type::before{right:100%}
.amado-family a:hover{filter:brightness(1.12);transform:translateY(-1px);box-shadow:0 4px 0 var(--d)}
.amado-family a:active{transform:translateY(2px);box-shadow:0 1px 0 var(--d)}
.amado-family a small{font-weight:600;color:#fff;font-size:.8rem}
.amado-family a:not([aria-current]) small::after{content:' \\2192'}
.amado-family a:focus-visible{outline:3px solid #1b1714;outline-offset:2px}
@media (max-width:1000px){.amado-family{grid-template-rows:auto auto;gap:0 .4rem;padding:.4rem .5rem 0}.amado-family-label{position:static;grid-column:1/-1;grid-row:1;justify-self:center;margin-bottom:.3rem;font-size:1.15rem}.amado-family a:first-of-type,.amado-family a:last-of-type,.amado-family-cats{grid-row:2}.amado-family a::before{width:calc(60px + .4rem)}}
@media (max-width:560px){.amado-family{font-size:.9rem}.amado-family a:first-of-type,.amado-family a:last-of-type{justify-self:stretch;align-self:stretch;align-items:center;padding:.35rem .4rem;text-align:center;white-space:nowrap}.amado-family a small{font-size:.72rem;white-space:normal}.amado-family-cats{width:97px;height:50px}.amado-family a::before{width:calc(48px + .4rem)}}
@media (max-width:360px){.amado-family{font-size:.8rem}.amado-family-cats{width:74px;height:38px}.amado-family a::before{width:calc(37px + .4rem)}}
@media (prefers-reduced-motion:reduce){.amado-family a{transition:none}.amado-family a:hover,.amado-family a:active{transform:none}}`;

export function amadoFamilyHtml({ current = 'libros' } = {}) {
  const links = AMADO_FAMILY.map(brand => {
    const isCurrent = brand.id === current;
    return `<a href="${brand.href}"${isCurrent ? ' aria-current="page"' : ''}>${brand.name}<small>${brand.hint}</small></a>`;
  }).join(AMADO_FAMILY_CATS);
  return `<style>${CSS}</style><nav class="amado-family" aria-label="Marcas de la familia Amado"><span class="amado-family-label">Familia Amado</span>${links}</nav>`;
}

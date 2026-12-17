// Mazo de autores: las cartas llegan juntas, en abanico, y se despliegan al
// tocarlas. Lo usan la portada (HomeV2Authors.astro) y la página Autores
// (/te-lo-traemos), donde abre la página. Sin JavaScript se muestra
// desplegado y todos los enlaces funcionan.
import { AUTHOR_DECK, longDate } from './autores-mazo.js';

const esc = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fact = (label, value) => `<span class="v2-card-fact"><span class="v2-card-label">${label}</span>${value}</span>`;

function cardHtml(author, index, page) {
  const spread = index - (AUTHOR_DECK.length - 1) / 2;
  const tilt = (spread * 2.2).toFixed(2);
  const drop = (Math.abs(spread) ** 1.6 * 1.1).toFixed(1);
  const years = `${author.born.slice(0, 4)}${author.died ? ` – ${author.died.slice(0, 4)}` : ''}`;
  const covers = author.covers.map((cover, i) => `<img class="v2-card-cover v2-card-cover-${i + 1}" src="${esc(cover.image)}" alt="${i === 0 ? esc(`Portada de ${cover.title}, de ${author.name}`) : ''}" width="480" height="640" loading="${page && i === 0 ? 'eager' : 'lazy'}" decoding="async">`).join('');
  const awards = author.awards.length
    ? fact(author.awards.length > 1 ? 'Premios' : 'Premio', `<span class="v2-card-awards">${author.awards.map(award => `<span>${esc(award)}</span>`).join('')}</span>`)
    : '';
  return `<li class="v2-deck-item" style="--tilt:${tilt}deg;--drop:${drop}px" data-born="${author.born}" data-died="${author.died || ''}">
      <a class="v2-card" href="${esc(author.href)}">
        <span class="v2-card-spine" aria-hidden="true">${esc(author.short)}</span>
        <span class="v2-card-covers"><span class="v2-card-country">${esc(author.country)}</span>${covers}</span>
        <span class="v2-card-body">
          <strong class="v2-card-name">${esc(author.name)}</strong>
          <small class="v2-card-place">${esc(author.place)}, ${years}</small>
          <span class="v2-card-movement">${esc(author.movement)}</span>
          <span class="v2-card-bio">${esc(author.bio)}</span>
          <span class="v2-card-facts">${fact('Estilo', `<span>${esc(author.style)}</span>`)}${awards}</span>
          <span class="v2-card-dates"><span class="v2-card-label">Efemérides</span><span>Nació el ${longDate(author.born)}</span>${author.died ? `<span>Murió el ${longDate(author.died)}</span>` : ''}</span>
          <span class="v2-card-efem" data-card-efem hidden></span>
          <span class="v2-card-cta">Ver sus ediciones <span aria-hidden="true">→</span></span>
        </span>
      </a>
    </li>`;
}

/**
 * `page: true` es la versión que abre la página Autores: título h1 y sin el
 * enlace final a esa misma página.
 */
export function autoresMazoHtml({ page = false, eyebrow, title, lead }) {
  const tag = page ? 'h1' : 'h2';
  return `<style>${AUTORES_MAZO_STYLES}</style>
<section id="v2-autores" class="v2-deck${page ? ' v2-deck-page' : ''}" aria-labelledby="v2-deck-title" data-deck data-state="open">
  <div class="v2-deck-head">
    <div>
      <p class="v2-deck-eyebrow">${esc(eyebrow)}</p>
      <${tag} id="v2-deck-title" class="v2-deck-title">${esc(title)}</${tag}>
      <p class="v2-deck-lead">${esc(lead)}</p>
    </div>
    <div class="v2-deck-actions">
      <p class="v2-deck-efem" data-deck-efem hidden><span>Próxima efeméride</span><a data-deck-efem-link href="/te-lo-traemos"></a></p>
      <button class="v2-deck-toggle" type="button" data-deck-toggle aria-controls="v2-deck-cards" aria-expanded="true" hidden><span data-deck-toggle-label>Juntar el mazo</span></button>
      <span class="v2-deck-arrows" data-deck-arrows hidden>
        <button type="button" data-deck-move="-1" aria-label="Cartas anteriores">←</button>
        <button type="button" data-deck-move="1" aria-label="Cartas siguientes">→</button>
      </span>
    </div>
  </div>
  <ol id="v2-deck-cards" class="v2-deck-cards" data-deck-cards>
    ${AUTHOR_DECK.map((author, index) => cardHtml(author, index, page)).join('\n    ')}
  </ol>
  ${page ? '' : '<p class="v2-deck-foot"><a href="/te-lo-traemos">Ver todos los autores <span aria-hidden="true">→</span></a></p>'}
</section>
<script type="module" src="/autores-mazo.js"></script>`;
}

const AUTORES_MAZO_STYLES = `
  .v2-deck {
    background: #1b1714;
    color: #fffaf3;
    padding: 3.5rem 1rem 3.2rem;
    overflow: clip;
  }

  .v2-deck-head,
  .v2-deck-cards,
  .v2-deck-foot {
    width: min(100%, 1360px);
    margin-inline: auto;
  }

  .v2-deck-head {
    display: grid;
    gap: 1.2rem;
    margin-bottom: 1.8rem;
  }

  .v2-deck-eyebrow {
    margin-bottom: 0.35rem;
    color: #ef8a68;
    font-size: 0.68rem;
    font-weight: 850;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .v2-deck-title {
    max-width: 14ch;
    color: #fffaf3;
    font-family: var(--font-display, 'Playfair Display', Georgia, serif);
    font-size: clamp(2rem, 5vw, 4.1rem);
    letter-spacing: -0.04em;
    line-height: 0.98;
  }

  .v2-deck-lead {
    max-width: 46ch;
    margin-top: 0.9rem;
    color: #d9cfc3;
    font-size: 0.98rem;
    line-height: 1.5;
  }

  .v2-deck-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.9rem 1.2rem;
  }

  .v2-deck-efem {
    display: grid;
    gap: 0.15rem;
    padding: 0.7rem 0.95rem;
    border: 1px solid #4a3f37;
    border-radius: 12px;
    max-width: 34ch;
  }

  .v2-deck-efem[hidden],
  .v2-deck-toggle[hidden],
  .v2-card-efem[hidden] { display: none; }

  .v2-deck-efem span {
    color: #ef8a68;
    font-size: 0.64rem;
    font-weight: 850;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .v2-deck-efem a {
    color: #fffaf3;
    font-size: 0.92rem;
    line-height: 1.35;
    text-decoration: underline;
    text-decoration-color: #7a6a5e;
    text-underline-offset: 4px;
  }

  .v2-deck-toggle {
    min-height: 48px;
    padding: 0 1.4rem;
    border: 0;
    border-radius: 999px;
    background: #ef6844;
    color: #1b1714;
    font: inherit;
    font-weight: 800;
    font-size: 0.95rem;
    cursor: pointer;
  }

  .v2-deck-toggle:hover { background: #ff7d58; }

  .v2-deck-arrows { display: none; gap: 0.5rem; }
  .v2-deck-arrows button {
    width: 48px;
    height: 48px;
    border: 1px solid #5a4d43;
    border-radius: 50%;
    background: transparent;
    color: #fffaf3;
    font-size: 1.15rem;
    cursor: pointer;
  }
  .v2-deck-arrows button:hover { border-color: #ef6844; color: #ef8a68; }
  .v2-deck-arrows button:focus-visible { outline: 3px solid #ffd9a8; outline-offset: 3px; }
  .v2-deck-toggle:focus-visible,
  .v2-card:focus-visible { outline: 3px solid #ffd9a8; outline-offset: 3px; }

  /* Desplegado: en el celular se deslizan de costado; en pantallas anchas, grilla. */
  .v2-deck-cards {
    list-style: none;
    padding: 0.4rem 0 1rem;
    display: flex;
    gap: 0.9rem;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: thin;
    scrollbar-color: #5a4d43 transparent;
  }

  .v2-deck-item {
    flex: 0 0 min(78vw, 270px);
    scroll-snap-align: start;
  }

  .v2-deck-item.is-next { order: -1; }

  .v2-card {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    border-radius: 16px;
    background: #fffaf3;
    color: #1b1714;
    text-decoration: none;
    overflow: hidden;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
    transition: transform 0.22s ease, box-shadow 0.22s ease;
  }

  .v2-card-spine { display: none; }

  .v2-card-covers {
    position: relative;
    display: block;
    height: 190px;
    background: #ead8cd;
    overflow: hidden;
  }

  .v2-card-cover {
    position: absolute;
    bottom: -18px;
    width: 104px;
    height: auto;
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border-radius: 6px;
    box-shadow: 0 8px 18px rgba(27, 23, 20, 0.35);
    transition: transform 0.25s ease;
  }

  .v2-card-cover-1 { left: 50%; margin-left: -52px; z-index: 3; bottom: -8px; width: 118px; margin-left: -59px; }
  .v2-card-cover-2 { left: 50%; margin-left: -138px; transform: rotate(-9deg); z-index: 2; }
  .v2-card-cover-3 { left: 50%; margin-left: 34px; transform: rotate(9deg); z-index: 1; }

  .v2-card-body {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    flex: 1;
    padding: 1rem 1.05rem 1.1rem;
  }

  .v2-card-country {
    position: absolute;
    z-index: 5;
    top: 10px;
    left: 10px;
    padding: 0.28rem 0.6rem;
    border-radius: 999px;
    background: #1b1714;
    color: #fffaf3;
    font-size: 0.64rem;
    font-weight: 850;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .v2-card-place {
    margin-top: -0.2rem;
    color: #8a5a48;
    font-size: 0.66rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .v2-card-movement {
    align-self: flex-start;
    margin-top: 0.15rem;
    padding: 0.28rem 0.6rem;
    border-left: 3px solid #b4442a;
    background: #f6ead9;
    color: #1b1714;
    font-size: 0.8rem;
    font-weight: 750;
    line-height: 1.25;
  }

  .v2-card-facts {
    display: grid;
    gap: 0.55rem;
    padding-top: 0.6rem;
    border-top: 1px solid #ead8cd;
  }

  .v2-card-fact {
    display: grid;
    gap: 0.12rem;
    color: #4b4038;
    font-size: 0.82rem;
    line-height: 1.38;
  }

  .v2-card-label {
    color: #b4442a;
    font-size: 0.6rem;
    font-weight: 850;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .v2-card-awards { display: grid; gap: 0.1rem; font-weight: 650; color: #1b1714; }

  .v2-card-name {
    font-family: var(--font-display, 'Playfair Display', Georgia, serif);
    font-size: 1.55rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.05;
  }

  .v2-card-bio { color: #4b4038; font-size: 0.9rem; line-height: 1.42; }

  .v2-card-dates {
    display: grid;
    gap: 0.1rem;
    padding-top: 0.6rem;
    border-top: 1px solid #ead8cd;
    color: #6b5b50;
    font-size: 0.8rem;
  }

  .v2-card-efem {
    align-self: flex-start;
    padding: 0.3rem 0.6rem;
    border-radius: 8px;
    background: #fbe3d8;
    color: #8f3520;
    font-size: 0.76rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .v2-card-cta {
    margin-top: auto;
    padding-top: 0.5rem;
    color: #b4442a;
    font-size: 0.86rem;
    font-weight: 800;
  }

  .v2-deck-foot { margin-top: 0.6rem; }

  .v2-deck-foot a {
    color: #fffaf3;
    font-size: 0.9rem;
    font-weight: 700;
    text-decoration: underline;
    text-decoration-color: #7a6a5e;
    text-underline-offset: 5px;
  }

  @media (hover: hover) {
    .v2-deck[data-state='open'] .v2-card:hover { transform: translateY(-6px); box-shadow: 0 18px 34px rgba(0, 0, 0, 0.45); }
    .v2-deck[data-state='open'] .v2-card:hover .v2-card-cover-2 { transform: rotate(-13deg) translateX(-6px); }
    .v2-deck[data-state='open'] .v2-card:hover .v2-card-cover-3 { transform: rotate(13deg) translateX(6px); }
  }

  /* Mazo junto: las cartas se enciman en abanico y muestran portada y lomo. */
  .v2-deck[data-state='closed'] .v2-deck-cards {
    gap: 0;
    overflow: visible;
    scroll-snap-type: none;
    justify-content: center;
    max-width: 1020px;
    padding: 1.6rem 0 2.6rem;
    cursor: pointer;
  }

  .v2-deck[data-state='closed'] .v2-deck-item {
    flex: 1 1 0;
    min-width: 0;
    order: 0;
    height: 232px;
    transform: translateY(var(--drop)) rotate(var(--tilt));
    transform-origin: 50% 120%;
  }

  .v2-deck[data-state='closed'] .v2-deck-item:last-child { flex: 0 0 168px; }

  .v2-deck[data-state='closed'] .v2-card {
    width: 168px;
    height: 232px;
    border: 3px solid #fffaf3;
    box-shadow: -8px 8px 20px rgba(0, 0, 0, 0.45);
  }

  .v2-deck[data-state='closed'] .v2-card-country,
  .v2-deck[data-state='closed'] .v2-card-body,
  .v2-deck[data-state='closed'] .v2-card-cover-2,
  .v2-deck[data-state='closed'] .v2-card-cover-3 { display: none; }

  .v2-deck[data-state='closed'] .v2-card-covers { height: 100%; }

  .v2-deck[data-state='closed'] .v2-card-cover-1 {
    inset: 0;
    margin: 0;
    width: 100%;
    height: 100%;
    border-radius: 0;
    box-shadow: none;
  }

  @media (hover: hover) {
    .v2-deck[data-state='closed'] .v2-deck-item:hover .v2-card { transform: translateY(-18px); }
  }

  @media (min-width: 720px) {
    .v2-deck { padding: 4.5rem 1.5rem 4rem; }

    .v2-deck-head {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: end;
    }

    .v2-deck-actions { justify-content: flex-end; }
    .v2-deck[data-state='open'] .v2-deck-arrows:not([hidden]) { display: inline-flex; }

    .v2-deck-item { flex-basis: 282px; }
    .v2-deck[data-state='open'] .v2-deck-cards { gap: 1.1rem; padding-bottom: 1.4rem; }

    .v2-deck[data-state='closed'] .v2-deck-item { height: 300px; }
    .v2-deck[data-state='closed'] .v2-deck-item:last-child { flex-basis: 218px; }
    .v2-deck[data-state='closed'] .v2-card { width: 218px; height: 300px; }

    .v2-deck[data-state='closed'] .v2-card-spine {
      display: block;
      position: absolute;
      z-index: 4;
      top: 0;
      left: 0;
      bottom: 0;
      width: 30px;
      padding: 0.7rem 0;
      background: #fffaf3;
      color: #1b1714;
      font-size: 0.7rem;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      white-space: nowrap;
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      text-align: right;
      line-height: 30px;
      overflow: hidden;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .v2-card,
    .v2-card-cover { transition: none; }
  }

  /* Página Autores: el mazo abre la página, con el título más contenido para
     que el abanico se vea sin bajar. */
  .v2-deck-page { padding-top: 1.6rem; }
  .v2-deck-page .v2-deck-title { text-wrap: balance; }
  .v2-deck-page .v2-deck-title { max-width: 24ch; font-size: clamp(1.7rem, 3.6vw, 2.9rem); line-height: 1.04; }
  .v2-deck-page .v2-deck-lead { max-width: 62ch; margin-top: 0.7rem; }
  .v2-deck-page .v2-deck-head { margin-bottom: 0.8rem; }
  @media (max-width: 719px) {
    /* En el celular el mazo va pegado al título y el botón queda debajo. */
    .v2-deck-page { display: flex; flex-direction: column; }
    .v2-deck-page .v2-deck-head { display: contents; }
    .v2-deck-page .v2-deck-cards { order: 1; }
    .v2-deck-page .v2-deck-actions { order: 2; flex-direction: column-reverse; align-items: stretch; margin-top: 0.6rem; }
    .v2-deck-page .v2-deck-efem { max-width: none; }
  }
  @media (min-width: 720px) {
    .v2-deck-page { padding: 2.2rem 1.5rem 2.6rem; }
    .v2-deck-page[data-state='closed'] .v2-deck-cards { max-width: 1240px; }
  }
`;

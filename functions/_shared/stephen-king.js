// Stephen King: qué libros suyos hay en stock y cómo se arman las sagas y
// los packs de la guía /libros-stephen-king-uruguay.
//
// Todo sale del catálogo en vivo: un tomo figura "En stock" cuando hay una
// publicación activa, con stock y con precio; si no, figura "Por encargo".
// Un pack muestra el total cuando todos sus tomos están en stock: la suma de
// los precios de cada libro con 10% de descuento (decisión de Seba,
// 11/12/2026). El pack se pide por WhatsApp; el carrito no cambia.
import { BASE } from './catalog.js';
import { slugify } from './slug.js';
import { buildWhatsAppMessage, whatsappHref } from '../../shared/whatsapp-messages.js';

export const KING_GUIDE_PATH = '/libros-stephen-king-uruguay';
export const PACK_DISCOUNT = 0.10;

export function packPrice(sum) {
  return Math.round(sum * (1 - PACK_DISCOUNT));
}

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('es')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim();
}

const KING_AUTHORS = new Set(['stephen king', 'king stephen']);

/** Un libro de Stephen King: autor cargado como King o su nombre en el título. */
export function isStephenKingBook(item) {
  if (!item) return false;
  if (KING_AUTHORS.has(normalizeText(item.author))) return true;
  const title = ` ${normalizeText(item.title)} `;
  return title.includes(' stephen king ') || title.includes(' king stephen ');
}

const GRAPHIC = /\b(comic|novela grafica|graphic novel|manga)\b/;

/** En stock para la web: activo, con unidades y con precio. */
export function isSellable(item) {
  return Boolean(item?.id && item?.title)
    && item.status === 'active'
    && (Number(item.available_quantity) || 0) > 0
    && Number(item.price) > 0;
}

// Cada tomo se reconoce por palabras de su título en español. Los títulos
// alternativos son los de ediciones anteriores, que todavía circulan usados.
export const KING_PACKS = Object.freeze([
  Object.freeze({
    id: 'torre-oscura',
    name: 'La Torre Oscura, la saga completa',
    note: 'Las ocho novelas en orden de lectura. El viento por la cerradura se lee entre el 4 y el 5.',
    volumes: Object.freeze([
      { label: '1. El pistolero', match: t => t.includes('pistolero') },
      { label: '2. La llegada de los tres', match: t => t.includes('llegada de los tres') || t.includes('la invocacion') },
      { label: '3. Las tierras baldías', match: t => t.includes('tierras baldias') },
      { label: '4. Mago y cristal', match: t => t.includes('mago y cristal') || t.includes('bola de cristal') },
      { label: '4.5. El viento por la cerradura', match: t => t.includes('viento por la cerradura') },
      { label: '5. Lobos del Calla', match: t => t.includes('lobos del calla') },
      { label: '6. Canción de Susannah', match: t => t.includes('cancion de susannah') },
      {
        label: '7. La Torre Oscura',
        match: t => t.includes('torre oscura')
          && /\b(7|vii)\b/.test(t)
          && !t.includes('pistolero') && !t.includes('susannah'),
      },
    ]),
  }),
  Object.freeze({
    id: 'clasicos-terror',
    name: 'Cinco clásicos para empezar',
    note: 'Las novelas que definieron a King: el primer libro, el hotel, el payaso, la enfermera y el cementerio.',
    volumes: Object.freeze([
      { label: 'Carrie', match: t => /\bcarrie\b/.test(t) },
      { label: 'El resplandor', match: t => t.includes('resplandor') && !t.includes('doctor sueno') },
      { label: 'It (Eso)', match: t => /\bit\b/.test(t) && !t.includes('if it bleeds') },
      { label: 'Misery', match: t => /\bmisery\b/.test(t) },
      { label: 'Cementerio de animales', match: t => t.includes('cementerio de animales') },
    ]),
  }),
]);

/** Para cada tomo del pack, las publicaciones de King en stock que lo son. */
export function packStatus(pack, kingBooks) {
  const novels = (kingBooks || []).filter(item => isSellable(item) && !GRAPHIC.test(normalizeText(item.title)));
  const volumes = pack.volumes.map(volume => {
    const matches = novels
      .filter(item => volume.match(normalizeText(item.title)))
      .sort((a, b) => Number(a.price) - Number(b.price));
    return { label: volume.label, book: matches[0] || null, editions: matches.length };
  });
  const complete = volumes.every(volume => volume.book);
  const listTotal = complete ? volumes.reduce((sum, volume) => sum + Number(volume.book.price), 0) : null;
  const total = complete ? packPrice(listTotal) : null;
  return { ...pack, volumes, complete, listTotal, total, inStock: volumes.filter(volume => volume.book).length };
}

export function packWhatsAppMessage(status) {
  const missing = status.volumes.filter(volume => !volume.book).map(volume => volume.label);
  return buildWhatsAppMessage({
    motive: `Pack Stephen King: ${status.name}`,
    page: `${BASE}${KING_GUIDE_PATH}`,
    situation: missing.length
      ? `Me faltan por encargo: ${missing.join(', ')}`
      : `Quiero el pack completo en stock, con 10% de descuento: ${money(status.total)} UYU`,
    closing: 'Quisiera armar este pack. ¿Me confirman precio y plazo? Gracias.',
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const money = value => `$${Number(value).toLocaleString('es-UY')}`;

export function packHtml(status) {
  const rows = status.volumes.map(volume => {
    if (!volume.book) {
      return `<li class="king-vol"><span>${escapeHtml(volume.label)}</span><span class="king-vol-state">Por encargo</span></li>`;
    }
    const href = `/libro/${encodeURIComponent(volume.book.id)}/${slugify(volume.book.title)}`;
    const editions = volume.editions > 1 ? ` · ${volume.editions} ediciones` : '';
    return `<li class="king-vol king-vol-stock"><a href="${escapeHtml(href)}">${escapeHtml(volume.label)}</a><span class="king-vol-state">En stock · ${escapeHtml(money(volume.book.price))}${escapeHtml(editions)}</span></li>`;
  }).join('');
  const summary = status.complete
    ? `Todos los tomos en stock. Pack completo con 10% de descuento: ${money(status.total)} UYU (por separado, ${money(status.listTotal)}).`
    : `${status.inStock} de ${status.volumes.length} en stock hoy. Los demás te los conseguimos por encargo, y el pack completo lleva 10% de descuento.`;
  const cta = status.complete ? 'Pedir el pack completo' : 'Completar el pack por encargo';
  return `<article class="king-pack" id="pack-${escapeHtml(status.id)}">
      <h3>${escapeHtml(status.name)}</h3>
      <p class="king-pack-note">${escapeHtml(status.note)}</p>
      <ol class="king-vols">${rows}</ol>
      <p class="king-pack-summary">${escapeHtml(summary)}</p>
      <a class="king-pack-cta" href="${escapeHtml(whatsappHref(packWhatsAppMessage(status)))}" target="_blank" rel="noopener noreferrer">${escapeHtml(cta)}</a>
    </article>`;
}

/** Bloque de packs para la guía: se arma con los libros de King en stock. */
export function kingPacksHtml(kingBooks) {
  const packs = KING_PACKS.map(pack => packStatus(pack, kingBooks));
  return `<section class="guide-section king-packs" aria-labelledby="king-packs-title">
      <h2 id="king-packs-title">Packs y sagas de Stephen King</h2>
      <p>Llevando el pack completo tenés 10% de descuento sobre la suma de los libros. Cada pack muestra qué tomos hay en stock ahora; si falta alguno, lo buscamos por encargo y te lo entregamos junto con el resto.</p>
      ${packs.map(packHtml).join('\n      ')}
    </section>`;
}

// Ejemplares de King a la venta en España (Wallapop, 13/12/2026): fotos de
// cada aviso pasadas a WebP en /images/stephen-king/. Cada ejemplar se
// consulta por WhatsApp: disponibilidad, precio y plazo se confirman en el
// momento, así que acá no figura precio.
export const KING_TRAEMOS = Object.freeze([
  ['misery-1988', 'Misery', 'Plaza & Janés, 1988. Primera edición'],
  ['it-primera-edicion', 'It', 'Plaza & Janés Éxitos. Primera edición'],
  ['el-resplandor', 'El resplandor', 'Plaza & Janés, colección Jet'],
  ['carrie', 'Carrie', 'Plaza & Janés'],
  ['christine', 'Christine', 'Plaza & Janés, colección Jet. Descatalogada'],
  ['maleficio', 'Maleficio', 'Plaza & Janés. Firmado como Richard Bachman'],
  ['historias-fantasticas', 'Historias fantásticas', 'Plaza & Janés'],
  ['misery-jet', 'Misery', 'Plaza & Janés, colección Jet, 1992'],
  ['it', 'It', 'Plaza & Janés, colección Jet'],
  ['el-pistolero', 'La Torre Oscura I: El pistolero', 'Plaza & Janés, tapa dura'],
  ['cancion-de-susannah', 'La Torre Oscura VI: Canción de Susannah', 'Plaza & Janés, con ilustraciones'],
  ['lobos-del-calla', 'La Torre Oscura V: Lobos del Calla', 'Plaza & Janés'],
  ['la-torre-oscura-7', 'La Torre Oscura VII: La Torre Oscura', 'Plaza & Janés'],
  ['corazones-en-la-atlantida', 'Corazones en la Atlántida', 'Plaza & Janés. Primera edición española'],
  ['buick-8', 'Buick 8, un coche perverso', 'Plaza & Janés. Primera edición'],
  ['la-historia-de-lisey', 'La historia de Lisey', 'Plaza & Janés, tapa dura'],
  ['mr-mercedes', 'Mr. Mercedes', 'Plaza & Janés. Primera edición, tapa dura'],
  ['la-cupula', 'La cúpula', 'Plaza & Janés'],
  ['si-te-gusta-la-oscuridad', 'Si te gusta la oscuridad', 'Plaza & Janés, tapa dura con sobrecubierta'],
  ['la-sangre-manda', 'La sangre manda', 'Plaza & Janés'],
].map(([id, title, publisher]) => Object.freeze({ id, title, publisher, image: `/images/stephen-king/${id}.webp` })));

export function traemosWhatsAppMessage(edition) {
  return buildWhatsAppMessage({
    motive: 'Edición de Stephen King para traer',
    book: `${edition.title} (${edition.publisher})`,
    author: 'Stephen King',
    page: `${BASE}${KING_GUIDE_PATH}#ejemplares`,
    closing: 'Me interesa este ejemplar. ¿Me pasan fotos, estado, precio y plazo? Gracias.',
  });
}

/** Galería de ediciones que podemos traer, cada una con su consulta. */
export function kingTraemosHtml() {
  const other = buildWhatsAppMessage({
    motive: 'Edición de Stephen King para traer',
    author: 'Stephen King',
    page: `${BASE}${KING_GUIDE_PATH}#ejemplares`,
    closing: 'Busco otra edición de Stephen King. Les cuento cuál. Gracias.',
  });
  const cards = KING_TRAEMOS.map(edition => `<li class="king-ed">
        <img src="${escapeHtml(edition.image)}" alt="Foto del ejemplar de ${escapeHtml(edition.title)}, ${escapeHtml(edition.publisher)}" width="480" height="640" loading="lazy" decoding="async">
        <div class="king-ed-body">
          <h3>${escapeHtml(edition.title)}</h3>
          <p>${escapeHtml(edition.publisher)}</p>
          <a href="${escapeHtml(whatsappHref(traemosWhatsAppMessage(edition)))}" target="_blank" rel="noopener noreferrer">Consultar</a>
        </div>
      </li>`).join('\n      ');
  return `<section class="guide-section king-traemos" id="ejemplares" aria-labelledby="king-traemos-title">
      <h2 id="king-traemos-title">Podemos traerte estos ejemplares</h2>
      <p>Ejemplares de King que hoy están a la venta en España: primeras ediciones, la colección Jet de Plaza & Janés y tomos de La Torre Oscura. Consultá por cualquiera de ellos o por el que desees: te confirmamos que siga disponible y te pasamos su estado, el precio final en pesos y el plazo antes de que decidas.</p>
      <ul class="king-eds">
      ${cards}
      <li class="king-ed king-ed-otra">
        <div class="king-ed-body">
          <h3>¿Buscás otra edición?</h3>
          <p>Contanos el título, la editorial o mandanos una foto de la tapa, y la buscamos para vos.</p>
          <a href="${escapeHtml(whatsappHref(other))}" target="_blank" rel="noopener noreferrer">Pedir la que deseo</a>
        </div>
      </li>
      </ul>
    </section>`;
}

export const KING_TRAEMOS_STYLES = `
    .king-eds{list-style:none;padding:0!important;margin-top:1rem;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem!important}
    .king-ed{display:flex;flex-direction:column;border:1px solid #e2dbd0;border-radius:.75rem;overflow:hidden;background:#fff}
    .king-ed img{display:block;width:100%;height:auto;aspect-ratio:3/4;object-fit:cover;background:#eee7de}
    .king-ed-body{padding:.65rem;display:flex;flex-direction:column;gap:.2rem;flex:1}
    .king-ed h3{font-size:.88rem;line-height:1.3}
    .king-ed p{font-size:.78rem;color:#6b6157;margin:0!important}
    .king-ed a{display:inline-flex;justify-content:center;min-height:44px;align-items:center;margin-top:auto;padding:.45rem .8rem;border-radius:.6rem;background:#25d366;color:#0b2e17;text-decoration:none;font-weight:800;font-size:.86rem}
    .king-ed-body p+a{margin-top:.55rem}
    .king-ed-otra{background:#18120e;color:#fff;border-color:#18120e}
    .king-ed-otra .king-ed-body{padding:1rem;justify-content:center}
    .king-ed-otra h3{font-family:Georgia,"Times New Roman",serif;font-size:1.1rem}
    .king-ed-otra p{color:#e2dbd0;font-size:.88rem}
    @media(min-width:640px){.king-eds{grid-template-columns:repeat(4,minmax(0,1fr))}}`;

export const KING_PACK_STYLES = `
    .king-pack{border-top:1px solid #e2dbd0;padding-top:1rem;margin-top:1rem}
    .king-pack h3{font-family:Georgia,"Times New Roman",serif;font-size:1.1rem}
    .king-pack-note{color:#50463e;font-size:.92rem;margin-top:.2rem}
    .king-vols{list-style:none;padding:0!important;margin-top:.6rem;display:grid;gap:0!important}
    .king-vol{display:flex;justify-content:space-between;gap:.75rem;padding:.45rem 0;border-bottom:1px dashed #e2dbd0;font-size:.93rem}
    .king-vol-state{color:#6b6157;white-space:nowrap;font-size:.84rem}
    .king-vol-stock .king-vol-state{color:#154936;font-weight:700}
    .king-pack-summary{margin-top:.6rem;font-weight:700}
    .king-pack-cta{display:inline-flex;min-height:44px;align-items:center;margin-top:.6rem;padding:.55rem 1rem;border-radius:.6rem;background:#18120e;color:#fff;text-decoration:none;font-weight:700;font-size:.9rem}
    @media(max-width:480px){.king-vol{flex-direction:column;gap:.1rem}}`;

// Dibujo propio de la página para vender libros: un estante visto a través del
// celular. Muestra de un vistazo la foto que hace falta: lomos de frente, un
// estante por foto. Es SVG en línea, sin archivos ni pedidos extra.

// [ancho, alto, color] de cada lomo, de izquierda a derecha.
const SPINES = [
  [30, 150, '#8f493b'], [22, 132, '#d9b26a'], [36, 158, '#3f5a4c'], [26, 140, '#efe3cd'],
  [20, 150, '#6b2f28'], [34, 126, '#c98a4b'], [28, 156, '#2f4256'], [24, 144, '#b9583f'],
  [38, 150, '#7d6a4f'], [22, 134, '#efe3cd'], [30, 158, '#4d6b5a'], [26, 142, '#8f493b'],
  [34, 152, '#d9b26a'], [20, 128, '#2f4256'], [32, 156, '#a34a36'], [26, 138, '#5b4a3a'],
  [36, 150, '#c9b48c'], [24, 146, '#3f5a4c'],
];
const FLOOR = 196;

function spinesSvg() {
  let x = 24;
  return SPINES.map(([width, height, fill]) => {
    const y = FLOOR - height;
    const band = fill === '#efe3cd' || fill === '#c9b48c' || fill === '#d9b26a' ? '#6b2f28' : '#f1dfb8';
    const spine = `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="2" fill="${fill}"/>`
      + `<path d="M${x + 4} ${y + 16}h${width - 8}M${x + 4} ${y + 22}h${width - 8}M${x + 4} ${FLOOR - 18}h${width - 8}" stroke="${band}" stroke-width="2"/>`
      + `<path d="M${x + width / 2} ${y + 36}v${Math.round(height * 0.34)}" stroke="${band}" stroke-width="4" stroke-linecap="round"/>`;
    x += width + 2;
    return spine;
  }).join('');
}

export const SHELF_PHOTO_HTML = `<figure class="shelf-photo">
        <svg viewBox="0 0 600 230" role="img" aria-label="Un estante con libros antiguos encuadrado de frente con el celular, con todos los lomos a la vista">
          <rect width="600" height="230" fill="#e9dcc8"/>
          ${spinesSvg()}
          <rect y="${FLOOR}" width="600" height="14" fill="#7a5236"/><rect y="${FLOOR + 14}" width="600" height="20" fill="#5c3c27"/>
          <rect x="128" y="10" width="344" height="206" rx="20" fill="none" stroke="#18120e" stroke-width="10"/>
          <path d="M150 58V32h26M450 58V32h-26M150 168v26h26M450 168v26h-26" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <figcaption>Un estante por foto, de frente y con los lomos a la vista.</figcaption>
      </figure>`;

export const SHELF_PHOTO_STYLES = `
    .shelf-photo{margin-top:1.1rem}
    .shelf-photo svg{display:block;width:100%;height:auto;border-radius:.75rem}
    .shelf-photo figcaption{margin-top:.45rem;color:#50463e;font-size:.9rem}`;

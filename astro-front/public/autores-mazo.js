// Mazo de autores: despliega y junta las cartas y marca la efeméride más
// cercana. Lo cargan la portada y /te-lo-traemos (shared/autores-mazo-html.js).
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * Próxima efeméride de una carta a partir de `today` (YYYY-MM-DD, hora de
 * Uruguay): la más cercana entre nacimiento y muerte. Devuelve los días que
 * faltan, los años que se cumplen y el texto para mostrar.
 */
export function nextEfemeride(author, today) {
  const [ty, tm, td] = today.split('-').map(Number);
  const base = Date.UTC(ty, tm - 1, td);
  const options = [['born', 'de su nacimiento'], ['died', 'de su muerte']]
    .filter(([key]) => author[key])
    .map(([key, label]) => {
      const [y, m, d] = author[key].split('-').map(Number);
      let year = ty;
      if (Date.UTC(year, m - 1, d) < base) year += 1;
      const days = Math.round((Date.UTC(year, m - 1, d) - base) / 86400000);
      const when = days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `El ${d} de ${MONTHS[m - 1]}`;
      return { kind: key, days, years: year - y, text: `${when} se cumplen ${year - y} años ${label}` };
    });
  return options.sort((a, b) => a.days - b.days)[0] || null;
}

const deck = typeof document === 'undefined' ? null : document.querySelector('[data-deck]');
const list = deck?.querySelector('[data-deck-cards]');
const toggle = deck?.querySelector('[data-deck-toggle]');
const label = deck?.querySelector('[data-deck-toggle-label]');

if (deck && list && toggle && label) {
  const items = () => Array.from(list.querySelectorAll('.v2-deck-item'));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Efemérides con la fecha de Uruguay: la más cercana va arriba del mazo.
  try {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo' }).format(new Date());
    let nearest = null;
    for (const item of items()) {
      const efem = nextEfemeride({ born: item.dataset.born, died: item.dataset.died || null }, today);
      if (!efem) continue;
      if (efem.days <= 60) {
        const badge = item.querySelector('[data-card-efem]');
        badge.textContent = efem.text;
        badge.hidden = false;
      }
      if (!nearest || efem.days < nearest.efem.days) nearest = { item, efem };
    }
    if (nearest) {
      nearest.item.classList.add('is-next');
      list.appendChild(nearest.item);
      // El abanico se calcula por posición: al mover la carta se recalcula.
      const all = items();
      all.forEach((item, index) => {
        const spread = index - (all.length - 1) / 2;
        item.style.setProperty('--tilt', `${(spread * 2.2).toFixed(2)}deg`);
        item.style.setProperty('--drop', `${(Math.abs(spread) ** 1.6 * 1.1).toFixed(1)}px`);
      });
      const box = deck.querySelector('[data-deck-efem]');
      const link = deck.querySelector('[data-deck-efem-link]');
      const name = nearest.item.querySelector('.v2-card-name').textContent;
      const text = nearest.efem.text;
      link.textContent = `${name}: ${text.charAt(0).toLowerCase()}${text.slice(1)}.`;
      link.href = nearest.item.querySelector('.v2-card').getAttribute('href');
      box.hidden = false;
    }
  } catch (error) {
    // Sin fecha local las cartas quedan con sus fechas de nacimiento y muerte.
  }

  const centers = () => new Map(items().map(item => {
    const rect = item.getBoundingClientRect();
    return [item, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }];
  }));

  const setState = (state, animate) => {
    const before = animate && !reduceMotion ? centers() : null;
    deck.dataset.state = state;
    const closed = state === 'closed';
    toggle.setAttribute('aria-expanded', String(!closed));
    label.textContent = closed ? 'Desplegar el mazo' : 'Juntar el mazo';
    for (const link of list.querySelectorAll('.v2-card')) {
      if (closed) link.setAttribute('tabindex', '-1');
      else link.removeAttribute('tabindex');
    }
    if (!closed) list.scrollLeft = 0;
    if (!before) return;
    const after = centers();
    items().forEach((item, index) => {
      const from = before.get(item);
      const to = after.get(item);
      const final = getComputedStyle(item).transform;
      const end = final === 'none' ? 'translate(0, 0)' : final;
      item.animate(
        [
          { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(0.8)`, opacity: 0.6 },
          { transform: end, opacity: 1 },
        ],
        { duration: 520, delay: index * 22, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
      );
    });
  };

  const arrows = deck.querySelector('[data-deck-arrows]');
  if (arrows) {
    arrows.hidden = false;
    arrows.addEventListener('click', event => {
      const button = event.target.closest('[data-deck-move]');
      if (!button) return;
      list.scrollBy({ left: Number(button.dataset.deckMove) * list.clientWidth * 0.8, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  }

  toggle.hidden = false;
  setState('closed', false);

  toggle.addEventListener('click', () => setState(deck.dataset.state === 'closed' ? 'open' : 'closed', true));

  // Con el mazo junto, tocar cualquier carta lo despliega en lugar de navegar.
  list.addEventListener('click', event => {
    if (deck.dataset.state !== 'closed') return;
    event.preventDefault();
    setState('open', true);
  });
}

import data from "./catalogo.json";
import { consulta } from "./consulta.js";

const src = (name) => "/oraculos/imagenes/" + name;

const $ = (q) => document.querySelector(q),
  el = (id) => document.getElementById(id);
const paths = {
  heart:
    '<path d="M20.5 5.5a5.4 5.4 0 0 0-7.6 0l-.9 1-.9-1a5.4 5.4 0 0 0-7.6 7.7L12 21l8.5-7.8a5.5 5.5 0 0 0 0-7.7Z"/>',
  photo:
    '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-5 5 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.6"/><path d="m16 16 5 5"/>',
  zoom: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6M10 7v6"/>',
  truck:
    '<path d="M3 17H1V5h13v12H8m6-9h4l4 5v4h-2m-6 0h2m-2-4h8"/><circle cx="5.5" cy="17.5" r="2.3"/><circle cx="18" cy="17.5" r="2.3"/>',
  wa: '<path d="M3.6 17A9.7 9.7 0 1 1 7 20.4l-5 1.5L3.6 17Z"/><path stroke="none" fill="currentColor" d="M8.2 6.5c-.9 0-1.9 1.5-1.9 2.7 0 3.4 5.2 8.3 8.8 8.3 1.3 0 2.8-1 2.8-2.4 0-.4-2.8-1.9-3.1-1.7l-1.3 1.4c-1.7-.6-3.2-2-4-3.7l1.1-1.5-1.3-3.1Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};
function icon(k, s = 20) {
  return `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${paths[k]}</svg>`;
}
document
  .querySelectorAll("[data-icon]")
  .forEach((b) => (b.innerHTML = icon(b.dataset.icon)));
const norm = (x) =>
  x
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-·]/g, " ");
let saved = new Set();
try {
  saved = new Set(
    JSON.parse(localStorage.getItem("amado-oraculos-v1") || "[]")
      .map((isbn) => data.findIndex((d) => d.isbn === isbn))
      .filter((i) => i >= 0),
  );
} catch {}
let only = false,
  limit = 16,
  results = [],
  current,
  selected = 0;
const q = el("q"),
  topic = el("topic"),
  photos = el("photos"),
  grid = el("grid"),
  modal = el("modal"),
  full = el("full");
const highlights = [
  0, 2, 1, 7, 5, 11, 16, 3, 6, 118, 29, 4, 77, 65, 9, 23, 85, 97, 105, 76, 43,
  34, 46, 114, 15, 122, 176, 68, 22, 89, 39, 44,
];
const all = [
  ...new Set([
    ...highlights,
    ...data.filter((d) => d.cat !== "Otros libros").map((d) => d.i),
    ...data.map((d) => d.i),
  ]),
].map((i) => data[i]);
for (const d of data) d.index = norm([d.t, d.a, d.isbn, d.p, d.cat].join(" "));
for (const t of [...new Set(data.map((d) => d.cat))].sort((a, b) =>
  a.localeCompare(b, "es"),
))
  topic.add(new Option(t, t));
for (const [i, x, y, r] of [
  [16, -76, 6, -15],
  [11, 76, 6, 15],
  [2, 0, -3, -1],
]) {
  const d = data[i];
  el("fan").insertAdjacentHTML(
    "beforeend",
    `<button data-open="${i}" title="Ver ${d.t}" style="--x:${x}%;--y:${y}%;--r:${r}deg"><img alt="${d.t}" src="${src(d.pics[0][0])}"></button>`,
  );
}
function action(list, label, style = "") {
  return `<a target="_blank" rel="noopener noreferrer" class="action ${style}" href="${consulta(list)}" aria-label="${label} · ${list.length > 1 ? list.length + " títulos" : list[0].t}">${icon("wa")}${label}</a>`;
}
function savedUI() {
  el("favs").innerHTML =
    icon("heart") + "Favoritos" + (saved.size ? " (" + saved.size + ")" : "");
  el("favs").setAttribute("aria-pressed", only);
  document.querySelectorAll("[data-save]").forEach((b) => {
    const i = +b.dataset.save,
      on = saved.has(i);
    b.setAttribute("aria-pressed", on);
    b.setAttribute(
      "aria-label",
      (on ? "Quitar de favoritos · " : "Guardar en favoritos · ") + data[i].t,
    );
    if (b.classList.contains("fav"))
      b.innerHTML =
        icon("heart") + (on ? "Quitar de favoritos" : "Guardar en favoritos");
  });
}
function card(d) {
  const bg = [
    "#e8e8ef",
    "#e3ebe2",
    "#f4e5df",
    "#ebe5d9",
    "#e5e9df",
    "#e1e9ec",
    "#f0e4e7",
    "#ebe4ef",
  ][all.indexOf(d) % 8];
  return `<article><button class="show" data-open="${d.i}" aria-label="Ver ficha de ${d.t}"><span class="art" style="--tint:${bg}"><img loading="lazy" alt="" src="${src(d.pics[0][0])}">${d.pics.length > 1 ? '<span class="pics">' + icon("photo", 16) + " " + d.pics.length + "</span>" : ""}</span><h3>${d.t}</h3><p>${d.a || d.p}</p></button><button class="heart" data-save="${d.i}">${icon("heart")}</button>${action([d], "Consultar precio", "outline")}</article>`;
}
function render(reset = true) {
  if (reset) limit = 16;
  const terms = norm(q.value.trim().replace(/(\d)[- ](?=\d)/g, "$1")).split(
    /\s+/,
  );
  results = all.filter(
    (d) =>
      (!only || saved.has(d.i)) &&
      (!photos.checked || d.pics.length > 1) &&
      (!topic.value || topic.value === d.cat) &&
      terms.every((t) => d.index.includes(t)),
  );
  el("heading").textContent = only ? "Mis favoritos" : "Explorá la colección";
  el("tabs").innerHTML = [
    "",
    "Intuición",
    "Naturaleza",
    "Ángeles",
    "Luna y astrología",
    "Amor y vínculos",
    "Brujería y magia",
    "Otros libros",
  ]
    .map(
      (t) =>
        `<button class="pill" data-cat="${t}" aria-pressed="${t === topic.value && !only}">${t || "Todos"}</button>`,
    )
    .join("");
  el("total").textContent =
    results.length + (results.length === 1 ? " título" : " títulos");
  el("more").hidden = limit >= results.length;
  el("empty").hidden = !!results.length;
  $("#empty h3").textContent =
    only && !saved.size
      ? "Todavía no guardaste títulos"
      : "No encontramos coincidencias";
  $("#empty p").textContent =
    only && !saved.size
      ? "Tocá el corazón de una portada para guardarla en este dispositivo."
      : "Probá con otra palabra o quitá los filtros.";
  el("bulk").hidden = !only || !results.length;
  el("bulk").innerHTML = "";
  if (only)
    for (let i = 0; i < results.length; i += 10)
      el("bulk").insertAdjacentHTML(
        "beforeend",
        action(
          results.slice(i, i + 10),
          results.length > 10
            ? "Consultar del " +
                (i + 1) +
                " al " +
                Math.min(results.length, i + 10)
            : "Consultar selección por WhatsApp",
        ),
      );
  grid.innerHTML = results.slice(0, limit).map(card).join("");
  savedUI();
}
function toggle(i) {
  saved.has(i) ? saved.delete(i) : saved.add(i);
  try {
    localStorage.setItem(
      "amado-oraculos-v1",
      JSON.stringify([...saved].map((i) => data[i].isbn)),
    );
  } catch {}
  only ? render(false) : savedUI();
}
function clearFilters(show = false) {
  q.value = "";
  topic.value = "";
  photos.checked = false;
  only = show;
  render();
  el("catalogo").scrollIntoView();
}
el("favs").onclick = () => clearFilters(!only);
el("clear").onclick = () => clearFilters();
q.oninput = topic.onchange = photos.onchange = () => render();
el("more").onclick = () => {
  const old = limit;
  limit += 16;
  grid.insertAdjacentHTML(
    "beforeend",
    results.slice(old, limit).map(card).join(""),
  );
  el("more").hidden = limit >= results.length;
  savedUI();
  grid.children[old]?.querySelector("button").focus({ preventScroll: true });
};
function photo(n) {
  selected = (n + current.pics.length) % current.pics.length;
  const [file, caption] = current.pics[selected];
  el("photo").src = src(file);
  el("photo").alt = current.t + " · " + caption;
  el("caption").textContent = caption;
  document
    .querySelectorAll("[data-pic]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", +b.dataset.pic === selected),
    );
  if (full.open) {
    el("enlarged").src = src(file);
    el("enlarged").alt = el("photo").alt;
  }
}
function openProduct(i) {
  current = data[i];
  const d = current;
  const facts = [
    ["Editorial", d.p],
    ["Edición", d.year],
    ["Cartas", d.cards],
    ["Páginas", d.pages],
    ["ISBN", d.isbn],
  ].filter((pair) => pair[1]);
  el("detail").innerHTML =
    `<figure class="gallery"><button class="big" id="big" aria-label="Ampliar foto"><img id="photo" alt=""><span class="zoom">${icon("zoom")}</span></button>
 ${d.pics.length > 1 ? '<div class="thumbs">' + d.pics.map(([f, c], n) => `<button data-pic="${n}" aria-label="${c}"><img src="${src(f)}" alt=""></button>`).join("") + "</div>" : ""}
 <figcaption id="caption"></figcaption></figure>
 <div class="info"><div class="eyebrow">${d.cat}</div><h2 id="title">${d.t}</h2><div class="muted">${d.a}</div><p>${d.desc}</p>${d.extra ? "<p>" + d.extra + "</p>" : ""}
 <dl>${facts.map(([k, v]) => "<dt>" + k + "</dt><dd>" + v + "</dd>").join("")}</dl>
 <div class="delivery">${icon("truck", 22)}<span>Por encargo · Llegada estimada en <b>17 días</b> desde la confirmación, sujeta a disponibilidad.</span></div>
 ${action([d], "Consultar precio por WhatsApp")}<button class="fav" data-save="${d.i}"></button></div>`;
  photo(0);
  savedUI();
  modal.showModal();
  modal.scrollTop = 0;
  el("big").onclick = () => {
    full.showModal();
    photo(selected);
  };
}
for (const m of [modal, full]) {
  m.querySelector(".close").onclick = () => m.close();
  m.onclick = (e) => {
    if (e.target === m) m.close();
  };
}
el("enlarged").onclick = () => full.close();
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.open !== undefined) openProduct(+d.open);
  if (d.pic !== undefined) photo(+d.pic);
  if (d.cat !== undefined) {
    topic.value = d.cat;
    if (!d.cat) {
      only = false;
      photos.checked = false;
      q.value = "";
    }
    render();
  }
  if (d.save !== undefined) toggle(+d.save);
});
document.addEventListener("keydown", (e) => {
  if (modal.open && ["ArrowRight", "ArrowLeft"].includes(e.key)) {
    e.preventDefault();
    photo(selected + (e.key === "ArrowRight" ? 1 : -1));
  }
});
let x0;
for (const pane of [modal, full]) {
  pane.addEventListener(
    "touchstart",
    (e) => {
      x0 = e.target.closest(".big,#enlarged") ? e.touches[0].clientX : null;
    },
    { passive: true },
  );
  pane.addEventListener(
    "touchend",
    (e) => {
      if (x0 != null) {
        const dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 45) photo(selected + (dx < 0 ? 1 : -1));
      }
      x0 = null;
    },
    { passive: true },
  );
}
function inputs() {
  const compact = matchMedia("(max-width:610px)").matches;
  q.placeholder = compact ? "Buscar" : "Título, autor o ISBN";
  topic.options[0].text = compact ? "Temas" : "Todos los temas";
}
inputs();
window.addEventListener("resize", inputs);
render();

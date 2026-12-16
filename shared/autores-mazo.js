// Mazo de autores de la portada: una carta por autor con dato biográfico,
// tres portadas y sus efemérides (nacimiento y muerte). Cada carta lleva a
// la página del autor en "Te lo traemos" (functions/_shared/te-lo-traemos.js);
// un test comprueba que los slugs y las portadas existan.
//
// Fechas de nacimiento y muerte, país y premios contrastados con Wikidata el
// 15/12/2026. Bolaño figura allí con dos fechas de muerte (14 y 15 de julio
// de 2003): va el 15. Rulfo, con dos lugares (Apulco y Sayula): va Sayula.
// Corriente y estilo son una
// descripción editorial breve.
const T = '/images/te-lo-traemos';

// país, corriente, estilo, premios (hasta tres, los de mayor peso)
const PROFILE = Object.freeze({
  'juan-carlos-onetti': ['Uruguay', 'Generación del 45', 'Prosa densa y sombría, con narradores ambiguos.', ['Premio Cervantes 1980']],
  'felisberto-hernandez': ['Uruguay', 'Literatura fantástica rioplatense', 'Humor extraño, memoria y objetos que cobran vida.', []],
  'mario-benedetti': ['Uruguay', 'Generación del 45', 'Lenguaje claro y coloquial; oficina, ciudad y amor cotidiano.', ['Premio Reina Sofía de Poesía Iberoamericana 1999', 'Premio Internacional Menéndez Pelayo 2005']],
  'horacio-quiroga': ['Uruguay', 'Modernismo y cuento naturalista', 'Cuento breve y tenso; selva, amor y muerte.', []],
  'eduardo-galeano': ['Uruguay', 'Crónica y ensayo latinoamericano', 'Viñetas breves entre la historia, la crónica y la poesía.', ['American Book Award 1989', 'Premio Stig Dagerman 2010']],
  'mario-levrero': ['Uruguay', 'Los «raros» de la literatura uruguaya', 'Tono onírico e introspectivo, con humor.', ['Beca Guggenheim']],
  'jorge-luis-borges': ['Argentina', 'Literatura fantástica; ultraísmo en sus inicios', 'Prosa precisa y erudita; laberintos, espejos y tiempo.', ['Premio Formentor 1961', 'Premio Cervantes 1979']],
  'julio-cortazar': ['Argentina', 'Boom latinoamericano', 'Juego y humor; lo fantástico dentro de lo cotidiano.', ['Premio Médicis extranjero 1974']],
  'adolfo-bioy-casares': ['Argentina', 'Literatura fantástica argentina', 'Tramas fantásticas exactas, con ironía ligera.', ['Premio Cervantes 1990', 'Premio Internacional Alfonso Reyes 1990']],
  'ernesto-sabato': ['Argentina', 'Novela existencial', 'Narración introspectiva y oscura, de fondo existencial.', ['Premio Cervantes 1984', 'Premio Internacional Menéndez Pelayo 1997']],
  'gabriel-garcia-marquez': ['Colombia', 'Realismo mágico · Boom latinoamericano', 'Frase larga y envolvente; lo maravilloso contado con naturalidad.', ['Premio Nobel de Literatura 1982', 'Premio Rómulo Gallegos 1972']],
  'roberto-bolano': ['Chile', 'Infrarrealismo', 'Voces múltiples, poetas errantes y trama policial.', ['Premio Herralde 1998', 'Premio Rómulo Gallegos 1999']],
  'mario-vargas-llosa': ['Perú', 'Boom latinoamericano', 'Estructuras complejas, con varias voces y tiempos cruzados.', ['Premio Nobel de Literatura 2010', 'Premio Cervantes 1994', 'Premio Rómulo Gallegos 1967']],
  'pablo-neruda': ['Chile', 'Vanguardia y poesía social', 'Verso torrencial y sensorial, del amor a lo político.', ['Premio Nobel de Literatura 1971', 'Premio Nacional de Literatura de Chile 1945']],
  'juan-rulfo': ['México', 'Precursor del realismo mágico', 'Prosa parca y oral; voces de un mundo rural.', ['Premio Xavier Villaurrutia 1955', 'Premio Príncipe de Asturias de las Letras 1983']],
  'stephen-king': ['Estados Unidos', 'Terror contemporáneo', 'Terror en lo cotidiano, ritmo ágil y personajes cercanos.', ['Premio Bram Stoker a su carrera 2002', 'Medalla Nacional de las Artes 2014']],
});
const card = (slug, name, short, place, born, died, bio, folder, covers, href) => Object.freeze({
  slug, name, short, place, born, died, bio,
  country: PROFILE[slug][0],
  movement: PROFILE[slug][1],
  style: PROFILE[slug][2],
  awards: Object.freeze([...PROFILE[slug][3]]),
  href: href || `/te-lo-traemos/${slug}`,
  covers: Object.freeze(covers.map(([id, title]) => Object.freeze({ title, image: `${folder}/${id}.webp` }))),
});

export const AUTHOR_DECK = Object.freeze([
  card('juan-carlos-onetti', 'Juan Carlos Onetti', 'Onetti', 'Montevideo', '1909-07-01', '1994-05-30',
    'Inventó la ciudad de Santa María y recibió el Premio Cervantes en 1980.',
    `${T}/onetti`, [['el-astillero-catedra', 'El astillero'], ['la-vida-breve-1950', 'La vida breve'], ['juntacadaveres-premio-cervantes', 'Juntacadáveres']]),
  card('felisberto-hernandez', 'Felisberto Hernández', 'Felisberto', 'Montevideo', '1902-10-20', '1964-01-13',
    'Pianista y narrador; publicó Nadie encendía las lámparas en 1947.',
    `${T}/felisberto`, [['nadie-encendia-las-lamparas', 'Nadie encendía las lámparas'], ['cuentos-reunidos', 'Cuentos reunidos'], ['narraciones-incompletas', 'Narraciones incompletas']]),
  card('mario-benedetti', 'Mario Benedetti', 'Benedetti', 'Paso de los Toros', '1920-09-14', '2009-05-17',
    'Poeta y narrador de la Generación del 45; publicó La tregua en 1960.',
    `${T}/benedetti`, [['la-tregua-tapa-dura', 'La tregua'], ['inventario-visor', 'Inventario'], ['primavera-con-una-esquina-rota', 'Primavera con una esquina rota']]),
  card('horacio-quiroga', 'Horacio Quiroga', 'Quiroga', 'Salto', '1878-12-31', '1937-02-19',
    'Maestro del cuento rioplatense; publicó Cuentos de la selva en 1918.',
    `${T}/quiroga`, [['cuentos-de-la-selva-anaya', 'Cuentos de la selva'], ['cuentos-catedra', 'Cuentos'], ['el-sincope-blanco', 'El síncope blanco']]),
  card('eduardo-galeano', 'Eduardo Galeano', 'Galeano', 'Montevideo', '1940-09-03', '2015-04-13',
    'Publicó Las venas abiertas de América Latina en 1971 y la trilogía Memoria del fuego.',
    `${T}/galeano`, [['las-venas-abiertas', 'Las venas abiertas de América Latina'], ['el-libro-de-los-abrazos', 'El libro de los abrazos'], ['el-futbol-a-sol-y-sombra', 'El fútbol a sol y sombra']]),
  card('mario-levrero', 'Mario Levrero', 'Levrero', 'Montevideo', '1940-01-23', '2004-08-30',
    'Autor de La ciudad y de La novela luminosa, publicada en 2005.',
    `${T}/levrero`, [['la-novela-luminosa-mondadori', 'La novela luminosa'], ['la-ciudad-plaza-janes', 'La ciudad'], ['trilogia-involuntaria', 'Trilogía involuntaria']]),
  card('jorge-luis-borges', 'Jorge Luis Borges', 'Borges', 'Buenos Aires', '1899-08-24', '1986-06-14',
    'Publicó Ficciones en 1944 y El Aleph en 1949.',
    `${T}/borges`, [['ficciones-emece', 'Ficciones'], ['el-libro-de-arena', 'El libro de arena'], ['obras-completas-cuatro-tomos', 'Obras completas']]),
  card('julio-cortazar', 'Julio Cortázar', 'Cortázar', 'Bruselas', '1914-08-26', '1984-02-12',
    'Publicó Rayuela en 1963, la novela que se lee en más de un orden.',
    `${T}/cortazar`, [['rayuela-50-aniversario', 'Rayuela'], ['todos-los-fuegos-el-fuego', 'Todos los fuegos el fuego'], ['los-premios', 'Los premios']]),
  card('adolfo-bioy-casares', 'Adolfo Bioy Casares', 'Bioy Casares', 'Buenos Aires', '1914-09-15', '1999-03-08',
    'Publicó La invención de Morel en 1940 y recibió el Premio Cervantes en 1990.',
    `${T}/bioy`, [['la-invencion-de-morel-catedra', 'La invención de Morel'], ['plan-de-evasion', 'Plan de evasión'], ['historias-fantasticas', 'Historias fantásticas']]),
  card('ernesto-sabato', 'Ernesto Sabato', 'Sabato', 'Rojas', '1911-06-24', '2011-04-30',
    'Publicó El túnel en 1948 y Sobre héroes y tumbas en 1961.',
    `${T}/sabato`, [['el-tunel-catedra', 'El túnel'], ['sobre-heroes-y-tumbas-circulo', 'Sobre héroes y tumbas'], ['abaddon-1984', 'Abaddón el exterminador']]),
  card('gabriel-garcia-marquez', 'Gabriel García Márquez', 'García Márquez', 'Aracataca', '1927-03-06', '2014-04-17',
    'Publicó Cien años de soledad en 1967 y recibió el Premio Nobel en 1982.',
    `${T}/ggm`, [['cien-anos-de-soledad-conmemorativa', 'Cien años de soledad'], ['relato-de-un-naufrago', 'Relato de un náufrago'], ['del-amor-y-otros-demonios', 'Del amor y otros demonios']]),
  card('roberto-bolano', 'Roberto Bolaño', 'Bolaño', 'Santiago de Chile', '1953-04-28', '2003-07-15',
    'Publicó Los detectives salvajes en 1998; 2666 salió en 2004.',
    `${T}/bolano`, [['los-detectives-salvajes', 'Los detectives salvajes'], ['2666-anagrama', '2666'], ['estrella-distante', 'Estrella distante']]),
  card('mario-vargas-llosa', 'Mario Vargas Llosa', 'Vargas Llosa', 'Arequipa', '1936-03-28', '2025-04-13',
    'Publicó La ciudad y los perros en 1963 y recibió el Premio Nobel en 2010.',
    `${T}/vargas`, [['la-ciudad-y-los-perros-seix-barral', 'La ciudad y los perros'], ['la-fiesta-del-chivo', 'La fiesta del Chivo'], ['la-guerra-del-fin-del-mundo-seix-barral', 'La guerra del fin del mundo']]),
  card('pablo-neruda', 'Pablo Neruda', 'Neruda', 'Parral', '1904-07-12', '1973-09-23',
    'Publicó Veinte poemas de amor y una canción desesperada en 1924; Premio Nobel en 1971.',
    `${T}/neruda`, [['canto-general', 'Canto general'], ['residencia-en-la-tierra', 'Residencia en la tierra'], ['confieso-que-he-vivido-1977', 'Confieso que he vivido']]),
  card('juan-rulfo', 'Juan Rulfo', 'Rulfo', 'Sayula', '1917-05-16', '1986-01-07',
    'Publicó El llano en llamas en 1953 y Pedro Páramo en 1955.',
    `${T}/rulfo`, [['pedro-paramo-catedra', 'Pedro Páramo'], ['el-llano-en-llamas-rm', 'El llano en llamas'], ['obras-fce', 'Obras']]),
  card('stephen-king', 'Stephen King', 'Stephen King', 'Portland, Maine', '1947-09-21', null,
    'Publicó Carrie en 1974; siguieron El resplandor, It y La Torre Oscura.',
    '/images/stephen-king', [['it', 'It'], ['el-resplandor', 'El resplandor'], ['carrie', 'Carrie']], '/libros-stephen-king-uruguay'),
]);

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/** "1909-07-01" → "1 de julio de 1909". */
export function longDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
}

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

// Mesas por encargo (Seba, 02/01/2027): libros elegidos a mano para una persona y un momento, como la mesa de una librería,
// entre los miles que traemos por encargo. Cada mesa es una lista de ISBN; se muestran los que hoy tienen precio y plazo publicados.
// Para renovar una mesa se cambia su lista. Con menos de MESA_MINIMO libros a la venta la mesa deja de ofrecerse sola.
import { encargoEnMemoria } from './encargo-temas.js';
import { directosPorIsbn } from './libros-directos.js';

export const MESAS_PATH = '/libros-para';
export const MESA_MINIMO = 4;
export const MESAS = Object.freeze([
    {
        slug: 'quien-empieza-terapia', nombre: 'Para quien empieza terapia', frase: 'quien empieza terapia', tema: 'psicologia',
        bajada: 'Ansiedad, duelo, autoestima y apego: lecturas claras para acompañar un proceso personal, elegidas una por una.',
        isbns: [
            '9788410313255', '9786313130184', '9789507884467', '9789504976172', '9788433029096', '9789878223056',
            '9788410335806', '9788411721981', '9788416033249', '9788425442131', '9789500218252', '9789507884191',
            '9789508523709', '9788410358294', '9788419105820', '9789878220277', '9789877353921', '9789878220291',
            '9788433030986', '9788410121263', '9788410335387', '9789504990567', '9789877353815', '9789878310831',
        ],
    },
    {
        slug: 'quien-estudia-psicologia', nombre: 'Para quien estudia psicología', frase: 'quien estudia psicología', tema: 'psicologia',
        bajada: 'Freud, Lacan, Jung y textos de clínica que se piden en la carrera y se vuelven a abrir en el consultorio.',
        isbns: [
            '9788420674353', '9788491043720', '9789501204100', '9788418273216', '9788412768756', '9788416737314',
            '9788425453953', '9788472455528', '9788491045373', '9788494905407', '9789501239720', '9789505182664',
            '9789505188512', '9789505188628', '9789505188642', '9789505188673', '9789505579853', '9788425421082',
            '9788417855420', '9788495289841',
        ],
    },
    {
        slug: 'quien-lee-su-primer-mazo', nombre: 'Para quien lee su primer mazo', frase: 'quien lee su primer mazo de tarot', tema: 'esoterismo-tarot',
        bajada: 'Mazos con libro guía y manuales para aprender a tirar el tarot desde la primera carta.',
        isbns: [
            '9788415292807', '9788417851361', '9788499174815', '9788484454533', '9788441430563', '9788491115694',
            '9788411212908', '9788411722209', '9788411722698', '9788411723473', '9788411723572', '9788419105837',
            '9788491113126', '9788496746497', '9789501760217', '9789502814278', '9789502815299', '9789502817705',
            '9789877478730', '9788491112549', '9788411720915', '9786316541413', '9788417851590', '9789874820075',
        ],
    },
    {
        slug: 'quien-espera-un-bebe', nombre: 'Para quien espera un bebé', frase: 'quien espera un bebé', tema: 'familia-crianza',
        bajada: 'Embarazo, parto, lactancia, sueño y primeros meses: libros para leer de a poco y tener a mano.',
        isbns: [
            '9789502817460', '9789501533217', '9788491115182', '9789502417943', '9789507884887', '9789871853090',
            '9789876144179', '9789876297813', '9788479279165', '9788480169721', '9788480168236', '9788426145451',
            '9788466229975', '9788480168243', '9788494493164', '9788411327916', '9789500838443', '9788417761493',
        ],
    },
    {
        slug: 'quien-lee-un-cuento-antes-de-dormir', nombre: 'Para quien lee un cuento antes de dormir', frase: 'quien lee un cuento antes de dormir', tema: 'infantil-juvenil',
        bajada: 'Cuentos cortos, de buenas noches y para soñar, pensados para el último rato del día.',
        isbns: [
            '9789877973983', '9788466237338', '9791039533331', '9788417761493', '9789876741873', '9791039568708',
            '9791370345808', '9789878201191', '9788466245135', '9788484705871', '9789873504600', '9789877978087',
            '9789877976489', '9786071622426', '9788410847798', '9788412988321', '9788414052587', '9788417127022',
            '9788418900778', '9789875458048', '9789875458178', '9789878071305',
        ],
    },
    {
        slug: 'quien-cocina-en-casa', nombre: 'Para quien cocina en casa', frase: 'quien cocina en casa', tema: 'cocina-gastronomia',
        bajada: 'Recetarios para todos los días, pastelería, pan y cocinas del mundo para animarse a algo nuevo.',
        isbns: [
            '9788419043160', '9788415887720', '9789878152714', '9788415887799', '9788412033441', '9789502417653',
            '9789502417646', '9788419483645', '9789504991359', '9789464991659', '9789878150604', '9789504973638',
            '9788419483355', '9789504985358', '9788410469273', '9788415887485', '9788415887782', '9788448048327',
            '9789500743266', '9789500767132', '9789504931065', '9789504965961', '9789876374316', '9789876375030',
        ],
    },
    {
        slug: 'quien-empieza-a-meditar', nombre: 'Para quien empieza a meditar', frase: 'quien empieza a meditar o a practicar yoga', tema: 'religion-espiritualidad',
        bajada: 'Meditación, mindfulness y yoga explicados desde el comienzo, con los autores que más se recomiendan.',
        isbns: [
            '9788415887034', '9788472454132', '9788417399474', '9788491115328', '9789089986207', '9788472453098',
            '9788484456117', '9788484458135', '9788411212885', '9788472457157', '9788499886244', '9789501511673',
            '9788415887058', '9788499881379', '9788499883144', '9788499886022', '9788499886527', '9788499886633',
            '9788472451599', '9788419035585', '9788472451070', '9788484459453', '9788484459460', '9788499884974',
        ],
    },
]);
export const mesaPath = mesa => `${MESAS_PATH}/${mesa.slug}`;
export const mesaDe = slug => MESAS.find(m => m.slug === slug) || null;
export const mesasDeTema = tema => MESAS.filter(m => m.tema === tema);
const digitos = v => String(v ?? '').replace(/\D/g, '');

/** Los libros de cada mesa que hoy se pueden encargar, en el orden elegido: Map(slug -> libros). Nunca lanza. */
export async function librosDeMesas(ctx, mesas = MESAS) {
    const isbns = [...new Set(mesas.flatMap(m => m.isbns))];
    const [memoria, directos] = await Promise.all([
        encargoEnMemoria(ctx).catch(() => []),
        directosPorIsbn(ctx, isbns).catch(() => []),
    ]);
    const porIsbn = new Map();
    for (const libro of [...memoria, ...directos]) {
        const isbn = digitos(libro.isbn);
        if (isbn && !porIsbn.has(isbn)) porIsbn.set(isbn, libro);
    }
    return new Map(mesas.map(m => [m.slug, m.isbns.map(isbn => porIsbn.get(isbn)).filter(Boolean)]));
}

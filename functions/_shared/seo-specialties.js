/**
 * Especialidades con landing SEO autorizada.
 *
 * La lista es deliberadamente corta. Cada página debe responder una intención
 * comercial concreta, mostrar catálogo real y tener contenido propio. No se
 * crean variantes por país hasta que existan precios, pagos y logística
 * internacional específicos para esas variantes.
 */
export const SEO_SPECIALTIES = Object.freeze([
  {
    id: 'medicina',
    name: 'Medicina',
    title: 'Libros de Medicina de España y Latinoamérica | Amado',
    h1: 'Libros de medicina de España y Latinoamérica',
    description: 'Buscá libros de medicina publicados en España y Latinoamérica. Catálogo disponible en Uruguay y búsqueda manual de ediciones técnicas por autor, ISBN o especialidad.',
    audience: 'estudiantes, docentes, residentes y profesionales de la salud',
    intro: 'Reunimos textos de medicina disponibles en Uruguay y buscamos por encargo ediciones publicadas en España, Argentina y otros mercados editoriales. Trabajamos con la referencia exacta para distinguir una edición nueva de una reimpresión y evitar ofrecer un manual desactualizado.',
    topics: ['medicina clínica y diagnóstico', 'anatomía y fisiología', 'farmacología y terapéutica', 'patología', 'especialidades médicas', 'preparación académica y residencia'],
    keywords: ['medicina', 'medico', 'medica', 'anatomia', 'fisiologia', 'farmacologia', 'patologia', 'diagnostico clinico', 'terapeutica'],
    excludeKeywords: ['medicalizacion de', 'anatomia del espiritu'],
  },
  {
    id: 'oftalmologia',
    name: 'Oftalmología',
    title: 'Libros de Oftalmología de España y Latinoamérica | Amado',
    h1: 'Libros de oftalmología de España y Latinoamérica',
    description: 'Libros de oftalmología, retina, córnea, glaucoma y optometría. Consultá títulos de España y Latinoamérica, stock en Uruguay o búsqueda por encargo.',
    audience: 'oftalmólogos, residentes, optometristas, docentes y estudiantes',
    intro: 'Buscamos bibliografía de oftalmología por subespecialidad, autor, editorial, ISBN y edición. Podemos revisar catálogos de España, Argentina y otros países cuando el título no está disponible en Uruguay, confirmando siempre idioma, año de edición, formato, precio y plazo antes de cotizar.',
    topics: ['retina y vítreo', 'córnea y superficie ocular', 'glaucoma', 'cirugía ocular', 'diagnóstico por imágenes', 'optometría y baja visión'],
    keywords: ['oftalmologia', 'oftalmologico', 'oftalmologica', 'retina', 'cornea', 'glaucoma', 'optometria', 'refraccion ocular', 'cirugia ocular'],
  },
  {
    id: 'cirugia',
    name: 'Cirugía',
    title: 'Libros de Cirugía de España y Latinoamérica | Amado',
    h1: 'Libros de cirugía de España y Latinoamérica',
    description: 'Libros de cirugía general y especialidades quirúrgicas publicados en España y Latinoamérica. Catálogo en Uruguay y búsqueda manual de ediciones profesionales.',
    audience: 'cirujanos, residentes, instrumentistas, docentes y estudiantes de ciencias de la salud',
    intro: 'La bibliografía quirúrgica cambia según técnica, especialidad y edición. Por eso buscamos la referencia concreta y verificamos si se trata de cirugía general, abordajes mínimamente invasivos, anestesia, cuidados perioperatorios o instrumental, sin presentar una reimpresión como actualización.',
    topics: ['cirugía general', 'técnicas quirúrgicas', 'laparoscopia y cirugía mínimamente invasiva', 'anestesia', 'cuidados perioperatorios', 'instrumentación quirúrgica'],
    keywords: ['cirugia', 'quirurgico', 'quirurgica', 'laparoscopia', 'perioperatorio', 'perioperatoria', 'anestesia', 'instrumental quirurgico'],
  },
  {
    id: 'agricultura',
    name: 'Agricultura',
    title: 'Libros de Agricultura de España y Latinoamérica | Amado',
    h1: 'Libros de agricultura de España y Latinoamérica',
    description: 'Libros de agricultura, cultivos, suelos, riego y maquinaria agrícola de España y Latinoamérica. Comprá en Uruguay o pedí una búsqueda técnica por encargo.',
    audience: 'productores, técnicos rurales, ingenieros agrónomos, docentes y estudiantes',
    intro: 'Seleccionamos y buscamos bibliografía agrícola según cultivo, sistema productivo y nivel técnico. Consultamos ediciones de España, Argentina y otros mercados latinoamericanos, aclarando cuando una norma, producto fitosanitario o práctica depende del país de publicación.',
    topics: ['cultivos y producción vegetal', 'suelos y fertilidad', 'riego', 'sanidad vegetal', 'horticultura y fruticultura', 'maquinaria y agricultura sostenible'],
    keywords: ['agricultura', 'agronomia', 'agricola', 'cultivo', 'suelos', 'riego', 'fitosanitaria', 'horticultura', 'fruticultura', 'citricultura', 'agroecologia'],
  },
  {
    id: 'electrotecnia',
    name: 'Electrotecnia',
    title: 'Libros de Electrotecnia de España y Latinoamérica | Amado',
    h1: 'Libros de electrotecnia de España y Latinoamérica',
    description: 'Libros de electrotecnia, instalaciones, máquinas eléctricas y automatización publicados en España y Latinoamérica. Catálogo en Uruguay y encargos técnicos.',
    audience: 'técnicos, instaladores, ingenieros, docentes y estudiantes',
    intro: 'Buscamos manuales y textos de electrotecnia por tema, nivel, autor, editorial o ISBN. Antes de ofrecer una edición verificamos el país y el año, porque la normativa eléctrica, las unidades y los criterios de instalación pueden variar entre España, Uruguay y otros países latinoamericanos.',
    topics: ['instalaciones eléctricas', 'circuitos y medidas', 'máquinas eléctricas', 'automatización industrial', 'protecciones y tableros', 'seguridad y normativa'],
    keywords: ['electrotecnia', 'instalaciones electricas', 'maquinas electricas', 'circuitos electricos', 'electricidad industrial', 'automatizacion industrial', 'tableros electricos', 'alta tension'],
  },
  {
    id: 'psicologia',
    name: 'Psicología',
    title: 'Libros de Psicología para Estudiar y Ejercer | Amado',
    h1: 'Libros de psicología para estudiantes y profesionales',
    description: 'Libros de psicología clínica, psicoanálisis, psicoterapia, evaluación y neuropsicología. Catálogo en Uruguay y búsqueda de bibliografía por encargo.',
    audience: 'estudiantes universitarios, docentes, psicólogos, psicoterapeutas y otros profesionales de la salud mental',
    intro: 'Reunimos libros de psicología disponibles en Uruguay y buscamos por encargo bibliografía académica y profesional publicada en España, Argentina y otros mercados. Trabajamos con autor, ISBN, editorial, edición y nivel de estudio para distinguir manuales introductorios, textos clínicos y obras especializadas sin recomendar un título solamente por su popularidad.',
    topics: ['psicología clínica y psicopatología', 'psicoanálisis', 'psicoterapia', 'evaluación y psicodiagnóstico', 'neuropsicología', 'psicología cognitiva y conductual'],
    keywords: ['psicologia', 'psicologico', 'psicologica', 'psicoanalisis', 'psicoterapia', 'psicopatologia', 'neuropsicologia', 'psicodiagnostico', 'evaluacion psicologica', 'terapia cognitiva'],
    excludeKeywords: ['psicologia de ventas', 'psicologia del dinero'],
  },
  {
    id: 'psicoterapias-contextuales',
    name: 'Psicoterapias contextuales',
    title: 'Libros de Terapias Contextuales: ACT y DBT | Amado',
    h1: 'Libros de psicoterapias contextuales: ACT, DBT y mindfulness clínico',
    description: 'Libros de Terapia de Aceptación y Compromiso, Terapia Dialéctico Comportamental y mindfulness clínico para profesionales. Títulos en stock en Uruguay y búsqueda por encargo.',
    audience: 'psicólogos clínicos, psiquiatras, residentes, docentes y estudiantes de posgrado',
    intro: 'Reunimos bibliografía de terapias contextuales o de tercera ola: Terapia de Aceptación y Compromiso, Terapia Dialéctico Comportamental y programas de mindfulness aplicados a la clínica. Los títulos en stock están al final de esta presentación y, si necesitás otro, lo buscamos por encargo con el autor, el ISBN o una foto de la tapa.',
    presentation: [
      'Las psicoterapias contextuales, conocidas también como terapias de tercera ola, trabajan sobre la relación que cada persona tiene con sus pensamientos y emociones, y sobre el contexto en el que esa relación se vuelve un problema. Esta página reúne libros de la Terapia de Aceptación y Compromiso (ACT), la Terapia Dialéctico Comportamental (DBT), los programas basados en mindfulness y las terapias cognitivo conductuales que incorporan esas prácticas.',
      'La selección está pensada para psicólogas y psicólogos clínicos, psiquiatras, residentes, docentes y estudiantes de posgrado. Vas a encontrar manuales con protocolos de intervención, guías de ejercicios para el consultorio y textos para trabajar con adultos, parejas, adolescentes o en contextos escolares.',
      'Antes de elegir, conviene mirar a quién va dirigido cada libro: un manual de formación para terapeutas no cumple la misma función que una guía de ejercicios para pacientes. Cada título enlaza con su ficha en Amado Libros, donde podés revisar la edición. Si el libro que necesitás no figura en la lista, escribinos por WhatsApp y lo buscamos por encargo.',
    ],
    topics: ['Terapia de Aceptación y Compromiso (ACT)', 'Terapia Dialéctico Comportamental (DBT)', 'mindfulness aplicado a la clínica', 'terapia cognitivo conductual con mindfulness', 'trabajo con adolescentes y parejas', 'depresión y ansiedad desde la flexibilidad psicológica'],
    keywords: ['aceptacion y compromiso', 'act terapia', 'terapia act', 'act clinica', 'guia act', 'act en la', 'dialectico comportamental', 'dbt', 'mbsr', 'mindfulness integrado', 'cognitivo conductual con mindfulness', 'analitico funcional', 'terapia contextual', 'terapias contextuales'],
    excludeKeywords: ['homestuck'],
  },
  {
    id: 'trauma-y-apego',
    name: 'Trauma, disociación y apego',
    title: 'Libros de Trauma, Disociación y Apego | Amado',
    h1: 'Libros de trauma, disociación y apego: EMDR y teoría polivagal',
    description: 'Libros de trauma psicológico, disociación, EMDR, teoría polivagal y teoría del apego para profesionales. Títulos en stock en Uruguay y búsqueda por encargo.',
    audience: 'psicólogos clínicos, psiquiatras, psicoterapeutas, residentes, docentes y estudiantes de posgrado',
    intro: 'Reunimos bibliografía sobre trauma psicológico, disociación, EMDR, teoría polivagal y teoría del apego. Los títulos en stock están debajo de esta presentación y, si necesitás otro, lo buscamos por encargo con el autor, el ISBN o una foto de la tapa.',
    presentation: [
      'Las experiencias traumáticas y los vínculos de los primeros años dejan huellas que la clínica estudia desde hace décadas. Esta página reúne libros sobre trauma psicológico y trauma complejo, disociación, EMDR, teoría polivagal y teoría del apego, con textos fundacionales como los de John Bowlby y obras actuales de aplicación en el consultorio.',
      'La selección está pensada para psicólogas y psicólogos clínicos, psiquiatras, psicoterapeutas, residentes, docentes y estudiantes de posgrado. Vas a encontrar manuales de intervención, guías para evaluar el apego y el trauma en la infancia, textos sobre el abordaje de la disociación y del trastorno límite de la personalidad, y libros que explican la regulación del sistema nervioso para llevar al trabajo con pacientes.',
      'Antes de elegir, conviene mirar el nivel de cada libro: un tratado teórico cumple una función distinta a la de un manual de técnicas o una guía de divulgación bien fundamentada. Cada título enlaza con su ficha en Amado Libros, donde podés revisar la edición. Si el libro que necesitás no figura en la lista, escribinos por WhatsApp y lo buscamos por encargo.',
    ],
    topics: ['trauma complejo y trauma infantil', 'disociación y trastorno límite de la personalidad', 'EMDR y procesamiento del trauma', 'teoría polivagal y regulación del sistema nervioso', 'teoría del apego y evaluación del vínculo', 'intervención con niños, adolescentes y familias'],
    keywords: ['emdr', 'trauma complejo', 'trauma infantil', 'trauma precoz', 'trauma psicologico', 'evaluacion del trauma', 'curar el trauma', 'lo traumatico', 'disociacion', 'polivagal', 'bowlby', 'entender apego', 'entender el apego', 'evaluar el apego', 'vinculos del apego', 'neurobiologia del apego'],
    excludeKeywords: ['monstruo', 'mama lastima', 'criar con apego', 'crianza respetuosa'],
  },
  {
    id: 'veterinaria',
    name: 'Veterinaria',
    title: 'Libros de Veterinaria: Clínica y Producción Animal | Amado',
    h1: 'Libros de veterinaria: clínica, medicina equina y producción animal',
    description: 'Libros de veterinaria, medicina equina, producción bovina y farmacología veterinaria. Títulos en stock en Uruguay y búsqueda de bibliografía profesional por encargo.',
    audience: 'veterinarias y veterinarios, estudiantes de la carrera, técnicos de campo, productores ganaderos y criadores de caballos',
    intro: 'Reunimos libros de veterinaria disponibles en Uruguay y buscamos por encargo bibliografía publicada en España, Argentina y otros mercados editoriales. Trabajamos con el autor, el ISBN, la editorial y la edición para distinguir un manual clínico de una guía de campo, y una obra vigente de una simple reimpresión.',
    presentation: [
      'La medicina veterinaria abarca la clínica de animales de compañía, la medicina equina y la sanidad de los rodeos y majadas de producción. Esta página reúne en un mismo lugar los libros del área que tenemos en stock: manuales de farmacología, atlas ilustrados, guías de diagnóstico, textos de reproducción y obras sobre el manejo de explotaciones bovinas y ovinas.',
      'La selección está pensada para veterinarias y veterinarios en ejercicio, estudiantes de la carrera, técnicos de campo, productores ganaderos y criadores de caballos que buscan una fuente confiable de consulta. Vas a encontrar títulos sobre suturas, enfermedades infecciosas de los rumiantes, parasitología, ecografía reproductiva, rehabilitación de lesiones equinas y gestión de una clínica veterinaria.',
      'Antes de elegir, conviene revisar la especie y el nivel de cada libro: una guía práctica resulta ideal para la consulta diaria y un atlas o un tratado acompaña el estudio más profundo. Cada título enlaza con su ficha en Amado Libros, donde podés revisar la edición. Si el libro de veterinaria que necesitás no figura en la lista, escribinos por WhatsApp y lo buscamos por encargo con el autor, el ISBN o una foto de la tapa.',
    ],
    topics: ['clínica y cirugía veterinaria', 'farmacología y parasitología', 'medicina y reproducción equina', 'producción y sanidad bovina', 'enfermedades de rumiantes y porcinos', 'gestión de clínicas e inspección animal'],
    keywords: ['veterinaria', 'veterinarias', 'veterinario', 'veterinarios', 'bovina', 'bovino', 'bovinos', 'equina', 'equino', 'rumiantes', 'lesiones del caballo', 'masaje del caballo', 'ante mortem'],
    excludeKeywords: ['infantil', 'infantiles', 'superstar', 'jeringa', 'antigua', 'patrulla', 'moruchina', 'maletin', 'dentista', 'libro negro'],
  },
]);

export const SEO_SPECIALTY_IDS = new Set(SEO_SPECIALTIES.map(item => item.id));

export function findSeoSpecialty(id) {
  return SEO_SPECIALTIES.find(item => item.id === id) || null;
}

export function specialtyPath(id) {
  return `/especialidades/${id}`;
}

export function normalizeSpecialtyText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function isSpecialtyMatch(item, specialty) {
  const haystack = normalizeSpecialtyText([
    item?.title,
    item?.author,
  ].filter(Boolean).join(' '));
  const padded = ` ${haystack.replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const containsKeyword = keyword => padded.includes(` ${normalizeSpecialtyText(keyword).replace(/[^a-z0-9]+/g, ' ').trim()} `);
  if ((specialty.excludeKeywords || []).some(containsKeyword)) return false;
  return specialty.keywords.some(containsKeyword);
}

function isbnKey(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 10 || digits.length === 13 ? digits : '';
}

export function dedupeSpecialtyItems(items) {
  const seen = new Set();
  return items.filter(item => {
    const isbn = isbnKey(item?.isbn);
    const title = normalizeSpecialtyText(item?.title).replace(/[^a-z0-9]+/g, ' ').trim();
    const author = normalizeSpecialtyText(item?.author).replace(/[^a-z0-9]+/g, ' ').trim();
    const key = isbn ? `isbn:${isbn}` : (title && author ? `title-author:${title}|${author}` : '');
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

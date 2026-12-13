// Filtro de propiedad intelectual para altas automáticas (Amado Vintage, decisión de Seba 08/11/2026,
// después de la suspensión de la cuenta por "réplicas, falsificaciones y copias no autorizadas").
//
// Ultra agresivo a propósito: si el título o la editorial tienen una palabra de riesgo, el libro no se
// publica nunca, aunque sea un libro en papel legítimo. Perder un libro bueno cuesta poco; otra
// suspensión cuesta la cuenta.
//
// Casos reales que motivaron cada grupo:
//  - "Libro Digital Society For The Ib Diploma", "Dieci A1 - Libro + Ebook Interattivo": marcadas por
//    Mercado Libre como copia no autorizada (08/11/2026).
//  - "anillado", "encuadernado": marcadas antes por la misma política (suenan a fotocopia).
// 19/11/2026: "estilo", "tipo" y "pirata" sueltas frenaban libros legítimos (Ediciones del Pirata, "diabetes tipo 2", "estilo de vida"); Mercado Libre
// las advierte junto a una marca ajena ("tipo Nike"), así que ahora se retienen las MARCAS (incluidas las de lujo) y las frases "edición pirata".
// Fuentes: política de Mercado Libre de propiedad intelectual (prohíbe descargables y copias de libros
// como PDF; pide no usar "réplica", "símil", "tipo", "igual a", "idéntico", "estilo" en títulos).

// Cada entrada es una expresión sobre el texto normalizado (minúsculas, sin acentos, sin signos).
export const IP_RISK_PATTERNS=[
 // Digital, descargable, acceso online
 ['digital','\\bdigital(es)?\\b|\\bdigitaliz\\w*|\\bdigitalis\\w*|\\bdigitale\\b|\\bnumerique\\b|\\bdigitalausgabe\\b'],
 ['ebook','\\be ?books?\\b|\\be ?libro\\b|\\blibro electronico\\b|\\belectronic\\b|\\betext\\b|\\be text\\b'],
 ['formato_archivo','\\bpdf\\b|\\bepub\\b|\\bmobi\\b|\\bkindle\\b|\\bmp3\\b|\\bcd ?rom\\b|\\bdvd\\b|\\bmultirom\\b|\\bcd\\b|\\bdiscos?\\b'],
 ['descarga','\\bdescarga(s|ble|bles)?\\b|\\bdownload(able)?\\b|\\bonline\\b|\\bon line\\b|\\ben linea\\b'],
 ['acceso','\\bacceso\\b|\\baccess\\b|\\bcodigo\\b|\\bcode\\b|\\blicencia\\b|\\blicense\\b|\\bsuscripcion\\b|\\bsubscription\\b|\\bplataforma\\b|\\bplatform\\b'],
 ['interactivo','\\binteractiv[oae]s?\\b|\\binterattiv[oaei]\\b|\\binteractive\\b|\\bapp\\b|\\bapps\\b'],
 ['audio','\\baudio ?libro\\b|\\baudio ?book\\b|\\baudiolibro\\b'],
 // Copia, réplica, imitación
 ['copia','\\bcopias?\\b|\\bfotocopia(s|do|da)?\\b|\\bcopy\\b|\\bphotocop(y|ied)\\b|\\breplicas?\\b|\\breplica\\b|\\bfacsimil(ar|es)?\\b|\\bfacsimile\\b|\\bimitacion\\b|\\bpirata\\b|\\bgenerico\\b|\\bsimil\\b|\\bidentico\\b|\\bigual a\\b|\\bestilo\\b|\\btipo\\b'],
 // Encuadernación casera / impresión bajo demanda
 ['encuadernacion','\\banillad[oa]s?\\b|\\bespiralad[oa]s?\\b|\\bencuadernad[oa]s?\\b|\\bespiral\\b|\\bspiral\\b|\\bimpreso\\b|\\bimpresion\\b|\\breimpres[oa]\\b|\\bprint on demand\\b|\\bbajo demanda\\b'],
 // Kits y paquetes con componentes no físicos
 // Ejemplares de muestra o no destinados a la venta (motivo propio en el Brand Protection Program).
 ['muestra','\\bsaggio\\b|\\bcopia saggio\\b|\\bcampione\\b|\\bcampione gratuito\\b|\\bfuori commercio\\b|\\binspection copy\\b|\\bnot for resale\\b|\\bnot for sale\\b|\\bspecimen\\b|\\bsample copy\\b|\\bmuestra gratis\\b|\\bmuestra gratuita\\b|\\bejemplar de muestra\\b|\\bventa prohibida\\b|\\bprohibida su venta\\b|\\bejemplar de cortesia\\b|\\bcopia de cortesia\\b|\\breview copy\\b|\\badvance reader\\b|\\badvance readers\\b|\\buncorrected proof\\b|\\bdesk copy\\b|\\bpromotional copy\\b|\\bedicion del profesor\\b|\\bno destinado a la venta\\b'],
 // 12/12/2026: sólo 1 o 2 cifras antes de "libros": un año seguido de la editorial ("2025 Libros del Asteroide") no es un paquete.
 ['paquete','\\bpack\\b|\\bkit\\b|\\bbundle\\b|\\bcombo\\b|\\blote\\b|\\bsaga completa\\b|\\bcoleccion completa\\b|\\bbox ?set\\b|\\bx ?\\d{1,2} libros\\b|\\b\\d{1,2} libros\\b'],
 // Material de curso y de estudio (el de IB Diploma fue marcado como "contenido de curso", 08/11/2026):
 // suelen venir con códigos o plataformas y las editoriales los denuncian.
 ['material_de_curso','\\bdiploma\\b|\\bib\\b|\\bcourse ?books?\\b|\\bcourse\\b|\\bcurso\\b|\\bstudent s book\\b|\\bstudents book\\b|\\bstudent book\\b|\\bworkbook\\b|\\bwork book\\b|\\bteacher s\\b|\\bteachers\\b|\\bteacher\\b|\\blibro del alumno\\b|\\blibro del profesor\\b|\\bcuaderno de ejercicios\\b|\\bguia docente\\b|\\bexam practice\\b|\\bpractice tests?\\b|\\btest prep\\b|\\bsolucionario\\b|\\bsolutions manual\\b|\\bpearson\\b|\\bkerboodle\\b|\\bmylab\\b'],
 // Marcas de entretenimiento y juguetes que denuncian (Disney y Marvel aparecieron en la moderación
 // de la cuenta el 08/11/2026). Los libros sobre esas marcas también se dejan afuera.
 ['marca','\\bdisney\\b|\\bmarvel\\b|\\bpixar\\b|\\bstar wars\\b|\\bdc comics\\b|\\bbatman\\b|\\bsuperman\\b|\\bspider ?man\\b|\\bavengers\\b|\\bpokemon\\b|\\bnintendo\\b|\\bmario bros\\b|\\blego\\b|\\bbarbie\\b|\\bmattel\\b|\\bhasbro\\b|\\bhello kitty\\b|\\bsanrio\\b|\\bpeppa\\b|\\bpaw patrol\\b|\\bfrozen\\b|\\bminecraft\\b|\\bfortnite\\b|\\broblox\\b|\\bnaruto\\b|\\bdragon ball\\b|\\bone piece\\b|\\bfunko\\b|\\bwarner\\b|\\bnetflix\\b|\\bchanel\\b|\\bbirkin\\b|\\blouis vuitton\\b|\\bgucci\\b|\\bprada\\b|\\bdior\\b|\\brolex\\b|\\bcartier\\b'],
 // Casos que Mercado Libre ya dio de baja en cuentas del dueño por copia no autorizada o infracción de propiedad intelectual (correos 2023 a 2026, revisados el 22/11/2026):
 // "Los secretos de la mente millonaria" (Eker; baja en 3 cuentas), "Never Finished / Libera tu mente y gana la guerra" (Goggins), "Why Men Love Bitches" (Argov),
 // "Réplicas" (Eltit), "El Eternauta" y "El Códice Neshamá" (reclamo directo de un titular y aviso de Google). Son títulos muy copiados: se dejan afuera.
 ['reclamado_antes','\\bmente millonaria\\b|\\bmillionaire mind\\b|\\bnever finished\\b|\\blibera tu mente y gana\\b|\\bwhy men love bitches\\b|\\breplicas escritos sobre arte\\b|\\beternauta\\b|\\bcodice nesham'],
 // Marcas y personajes que aparecieron en bajas y reclamos (Supercell, Red Bull, ZAG/Miraculous, Swarovski, Pandora, Starbucks, Pierre Cardin, McLaren/Bburago, Stitch).
 ['marca_reclamada','\\bsupercell\\b|\\bbrawl stars\\b|\\bclash royale\\b|\\bclash of clans\\b|\\bred bull\\b|\\bmiraculous\\b|\\bladybug\\b|\\bswarovski\\b|\\bpandora\\b|\\bstarbucks\\b|\\bpierre cardin\\b|\\bmclaren\\b|\\bbburago\\b|\\bstitch\\b|\\blilo\\b'],
 // 23/11/2026: Aranzadi denunció por propiedad intelectual una publicación de catálogo en Vintage (MLU1543811562) y el vigía frenó todo.
 // Sale todo el grupo editorial (Aranzadi, Civitas, Lex Nova). "La Ley" no se pone porque es una frase común en títulos.
 ['editorial_reclamada','\\baranzadi\\b|\\bcivitas\\b|\\blex nova\\b|\\bthomson reuters\\b|\\babeledo perrot\\b|\\badriana hidalgo\\b'],
 // 12/12/2026 (Seba: "limpiá todo"), investigación sobre lo que recomiendan asesores y agencias de Mercado Libre:
 // "no destinado a la venta" y "cursos" son motivos de denuncia propios del Brand Protection Program; "autorizado" e
 // "inspirado" son palabras que los asesores piden no usar junto a una marca.
 ['no_destinado_venta','\\baudio incluido\\b|\\bcon audio\\b|\\bautorizad[oa]s?\\b|\\binspirad[oa]s?\\b|\\btienda oficial\\b'],
 // Editoriales de texto escolar e idiomas: las cinco infracciones de libros de la campaña fueron de
 // Hodder Education, Alma Edizioni y Eli Edizioni (Arriviamo! 3 no tenía ninguna palabra de riesgo).
 ['editorial_educativa','\\bhodder\\b|\\balma edizioni\\b|\\beli edizioni\\b|\\bloescher\\b|\\bzanichelli\\b|\\bedilingua\\b|\\bedelsa\\b|\\bsgel\\b|\\bdifusion\\b|\\bedinumen\\b|\\banaya ele\\b|\\bhueber\\b|\\bklett\\b|\\bcornelsen\\b|\\bhachette fle\\b|\\bcle international\\b|\\bmaison des langues\\b|\\bcambridge university press\\b|\\bcambridge english\\b|\\boxford university press\\b|\\bmacmillan education\\b|\\bnational geographic learning\\b|\\bcengage\\b|\\bmcgraw\\b|\\bexpress publishing\\b|\\bhelbling\\b|\\bsantillana\\b|\\bedebe\\b|\\bsm ediciones\\b|\\bkapelusz\\b|\\bpuerto de palos\\b|\\btinta fresca\\b|\\bmaipue\\b|\\bwiley\\b|\\belsevier\\b|\\bpanamericana\\b|\\bmarban\\b|\\bharcourt\\b|\\bsavvas\\b|\\bhoughton\\b'],
 // Alertas de la investigación del 19/11/2026 (planilla de Seba): palabras del filtro público de un integrador de
 // librerías (Fierro: sexo, kama sutra, prozac, clonazepam) y datos de contacto o desvío de la venta fuera de Mercado Libre
 // (WhatsApp, Telegram, correos y enlaces), que Mercado Libre prohíbe en título, descripción, fotos y preguntas.
 // Para la publicación automática son retención para revisión, no una sentencia: un libro puede tratar el tema.
 ['contacto','\\bwhats ?app\\b|\\bwsp\\b|\\bwa me\\b|\\btelegram\\b|\\bt me\\b|\\bgmail\\b|\\bhotmail\\b|\\bhttps?\\b|\\bwww\\b|\\bcodigo qr\\b|\\bllamanos\\b|\\bpaga por fuera\\b|\\bsin comision\\b'],
 ['adulto','\\bsexo\\b|\\bkama ?sutra\\b|\\bkamasutra\\b'],
 ['medicamento','\\bprozac\\b|\\bclonazepam\\b'],
 ['imitacion','\\bcounterfeit\\b|\\bknockoff\\b|\\bescanead[oa]s?\\b|\\bscanned\\b|\\bidentico a\\b|\\bigual a\\b'],
 // 02/12/2026, después de la segunda suspensión preventiva (levantada): filtro ultra duro pedido por Seba.
 // Palabras que suenan a copia, falsificación o versión no autorizada, aunque el libro sea legítimo. "Similar" y
 // "genérico" figuran en las listas de términos bloqueados que circulan entre vendedores de Brasil.
 ['falsificacion','\\bfalsificad[oa]s?\\b|\\bfalsificacion(es)?\\b|\\bfalsos?\\b|\\bfalsas?\\b|\\bfake\\b|\\bclon(es)?\\b|\\bclonad[oa]s?\\b|\\breproduccion(es)?\\b|\\breproduction\\b|\\bremasterizad[oa]\\b|\\bsimilar(es)?\\b'],
 ['no_oficial','\\bno oficial\\b|\\bunofficial\\b|\\bnon officiel\\b|\\bfan ?books?\\b|\\bfanfic\\w*\\b|\\bfan art\\b|\\binspirad[oa] en\\b|\\binspired by\\b|\\bcompatibles?\\b|\\bcompativel\\b|\\bunauthori[sz]ed\\b|\\bno autorizad[oa]s?\\b'],
 // Resúmenes y guías de obras ajenas: en Amazon son la denuncia de derechos de autor más común.
 ['resumen','\\bresumen(es)?\\b|\\bsummary\\b|\\bsummaries\\b|\\bapuntes\\b|\\bsinopsis\\b|\\bguia de lectura\\b|\\bstudy guide\\b|\\bcliffs ?notes\\b|\\bsparknotes\\b'],
 // Libros de texto que las grandes de texto universitario denuncian como falsificados (juicios en Estados Unidos, 2018)
 // y libros complementarios sin licencia (regla de Amazon KDP).
 ['texto_restringido','\\binternational edition\\b|\\bglobal edition\\b|\\bedicion internacional\\b|\\binstructor s?\\b|\\btest bank\\b|\\bcompanion\\b|\\bversion electronica\\b|\\bazw3?\\b|\\bedicion alternativa\\b|\\btapa generica\\b'],
 // Literal de la política de copias de Mercado Libre ("duplicados, copias de seguridad, de respaldo o backup") y
 // de las recomendaciones de Nubimetrics y UpSeller; "distribuidor oficial" es el ejemplo de denuncia de la documentación de ML.
 ['copia_ampliada','\\bbackups?\\b|\\brespaldo\\b|\\bduplicad[oa]s?\\b|\\balternativ[oa]s?\\b|\\baaa\\b|\\b1 1\\b|\\barchivos?\\b|\\blinks?\\b|\\benlaces?\\b|\\bformato electronico\\b|\\benvio por mail\\b|\\bdistribuidor oficial\\b|\\blicenciad[oa]s?\\b|\\bxerox\\b|\\bapostilas?\\b|\\breproducao\\b|\\bsemelhantes?\\b|\\blacrad[oa]s?\\b|\\bprimeira linha\\b|\\bnao oficial\\b|\\barquivos?\\b|\\bcopias? de seguridad\\b'],
 // 03/12/2026: términos que propusieron las revisiones externas (Gemini y una segunda IA) en portugués, italiano, francés,
 // alemán e inglés para material escolar, copias y formato digital.
 ['curso_multilingue','\\bcaderno do professor\\b|\\blivro do aluno\\b|\\bmaterial de apoio\\b|\\bquaderno\\b|\\bguida per l insegnante\\b|\\bmateriale didattico\\b|\\bcahier\\b|\\bguide pedagogique\\b|\\blehrerband\\b|\\bkopiervorlagen\\b|\\bteacher s guide\\b|\\binstructor manual\\b|\\bactivity book\\b|\\bpast papers\\b|\\bmaterial de estudio\\b|\\bfasciculos?\\b|\\bfascicol[oi]\\b|\\bdispensa\\b'],
 ['digital_multilingue','\\blivre numerique\\b|\\bdigitales buch\\b|\\blivro eletronico\\b|\\bdigital download\\b|\\bbaixar\\b|\\bdescarregar\\b|\\bchave de acesso\\b|\\bsob demanda\\b|\\bedicao internacional\\b|\\bproibida a venda\\b|\\bkopie\\b|\\bphotocopie\\b|\\bresumos?\\b'],
 ['hackeo','\\bhack(s|ing|er|ers)?\\b|\\bcrack(s|ed)?\\b|\\bkeygen\\b|\\bwarez\\b|\\bpirateria\\b|\\bpiracy\\b|\\bpiratear\\b|\\bjailbreak\\b'],
 // Franquicias, tecnología, autos y deportes con marca registrada: los bots de Mercado Libre marcan el nombre de la
 // marca en el título aunque sea un libro sobre ella. Se pierden libros legítimos a propósito.
 ['franquicia','\\bharry potter\\b|\\bhogwarts\\b|\\bfantastic beasts\\b|\\banimales fantasticos\\b|\\bgame of thrones\\b|\\bjuego de tronos\\b|\\bsimpsons?\\b|\\bbluey\\b|\\bsonic\\b|\\bzelda\\b|\\bsuper mario\\b|\\bmy hero academia\\b|\\bdemon slayer\\b|\\bkimetsu\\b|\\bjujutsu\\b|\\battack on titan\\b|\\bshingeki\\b|\\bsailor moon\\b|\\bghibli\\b|\\btotoro\\b|\\btransformers\\b|\\bhot wheels\\b|\\bplaymobil\\b|\\bstar trek\\b|\\bjurassic\\b|\\bscooby\\b|\\bsnoopy\\b|\\bpeanuts\\b|\\bgarfield\\b|\\bmickey\\b|\\bminnie\\b|\\bwinnie\\b|\\bbarney\\b|\\bteletubbies\\b|\\bmonster high\\b|\\bpj masks\\b|\\bcocomelon\\b|\\bsesame street\\b|\\bplaza sesamo\\b|\\bdungeons\\b|\\bwarhammer\\b|\\bmagic the gathering\\b|\\byu gi oh\\b|\\bbts\\b|\\btaylor swift\\b|\\bpara dummies\\b|\\bfor dummies\\b'],
 ['marca_tecnologia','\\bapple\\b|\\biphone\\b|\\bipad\\b|\\bipod\\b|\\bmacbook\\b|\\bmicrosoft\\b|\\bwindows\\b|\\bexcel\\b|\\bphotoshop\\b|\\billustrator\\b|\\badobe\\b|\\bautocad\\b|\\bandroid\\b|\\bgoogle\\b|\\bfacebook\\b|\\binstagram\\b|\\btiktok\\b|\\byoutube\\b|\\bplaystation\\b|\\bxbox\\b|\\bsony\\b|\\bsamsung\\b|\\bxiaomi\\b|\\bnikon\\b|\\bgopro\\b|\\bgo pro\\b|\\bgarmin\\b|\\bchatgpt\\b|\\bopenai\\b'],
 ['marca_consumo','\\bferrari\\b|\\bporsche\\b|\\blamborghini\\b|\\bharley\\b|\\bmercedes benz\\b|\\bbmw\\b|\\baudi\\b|\\bvolkswagen\\b|\\bcoca ?cola\\b|\\bnike\\b|\\badidas\\b|\\basics\\b|\\bpuma\\b|\\blevi s\\b|\\bzara\\b|\\bikea\\b|\\bmcdonald s?\\b|\\bnutella\\b|\\bnespresso\\b|\\bthermomix\\b|\\btupperware\\b|\\bpyrex\\b|\\bnatura\\b|\\bmary kay\\b|\\btom ford\\b|\\bvictorinox\\b|\\bfifa\\b|\\bnba\\b|\\bnfl\\b|\\bmlb\\b|\\buefa\\b|\\breal madrid\\b|\\bmanchester united\\b|\\bboca juniors\\b|\\bpenarol\\b'],
 // 09/12/2026 (Seba: "aplicalo completo"), investigación sobre material oficial de Mercado Libre, el toolkit del Brand
 // Protection Program (08/2024), herramientas que traen catálogos de Amazon y lo que denuncian las cámaras del libro
 // (CADRA, Caniem, ABDR, Cámara Chilena): material de estudio, palabras que prometen calidad de copia, marcas de la
 // Alianza Anticopias y ediciones autopublicadas o de impresión bajo demanda.
 ['calidad_de_copia','\\bprimera linea\\b|\\b1ra linea\\b|\\bprimera calidad\\b|\\b1ra calidad\\b|\\bprimeira qualidade\\b|\\boficial(es)?\\b|\\bofficial\\b|\\blicencia oficial\\b|\\bproducto original\\b'],
 ['marca_alianza','\\bmundial de futbol\\b|\\bcopa mundial\\b|\\bcopa del mundo\\b|\\bworld cup\\b|\\bqatar 2022\\b|\\bmundial 2026\\b|\\bfisher price\\b|\\bpolly pocket\\b|\\buno mattel\\b|\\bduplo\\b|\\bninjago\\b|\\bstranger things\\b|\\bmerlina\\b|\\bwednesday\\b|\\bsquid game\\b|\\bel juego del calamar\\b|\\bla casa de papel\\b|\\bbridgerton\\b'],
 ['material_estudio','\\bmanual(es)?\\b|\\bhandbooks?\\b|\\bguias? de\\b|\\banalisis de\\b|\\bpreparacion (para )?(el |la |los |las )?(examen(es)?|oposicion(es)?|concursos?|ingreso|selectividad|ebau|pau)\\b|\\boposicion(es)?\\b|\\bexamen(es)?\\b|\\bexams?\\b|\\blibros? de texto\\b|\\btextbooks?\\b|\\bcuadernos? de (trabajo|actividades|ejercicios)\\b|\\bejercicios\\b|\\bpreuniversitari[oa]\\b|\\btoefl\\b|\\bielts\\b|\\bdele\\b'],
 ['autopublicado','\\bindependently published\\b|\\bcreate ?space\\b|\\bautoedicion\\b|\\bautoeditad[oa]\\b|\\bautopublicad[oa]\\b|\\bself published\\b|\\bkindle direct\\b|\\bkdp\\b|\\blulu\\b|\\bbubok\\b|\\bamazon digital\\b|\\bedicion de autor\\b|\\bedicion del autor\\b'],
];
const COMPILED=IP_RISK_PATTERNS.map(([name,re])=>[name,new RegExp(re)]);
// Nombres cortos de editoriales educativas que también son palabras comunes ("alma", "eli"): sólo se
// buscan en el campo editorial, nunca en el título.
const SHORT_PUBLISHERS=/^(alma|eli|oup|richmond|estrada|mandioca|didier)(\s|$)/;
// 12/12/2026: titulares con convenio con Mercado Libre o con denuncias documentadas (convenio de la Corporación del
// Libro de Chile, CADRA en Argentina, Thomson Reuters). Son nombres que también aparecen en títulos ("La ley de...",
// "Antártica"), por eso se buscan sólo en el campo editorial.
const PUBLISHERS_ONLY=/\b(la ley|losada|antartica|zig ?zag|catalonia|ediciones uc|panini)\b/;
// 12/12/2026 (Seba: "limpiá todo"): Grupo Planeta y Penguin Random House tienen tienda oficial en Mercado Libre y
// firmaron el convenio de la Corporación del Libro de Chile; Penguin hizo la denuncia penal de los 153 mil libros de
// Santiago. En Vintage sumaban 5.344 activas con 2 ventas en total: salen con todos sus sellos.
const GRANDES_GRUPOS=/\b(planeta|geoplaneta|seix barral|ediciones destino|paidos|espasa|booket|tusquets|editorial critica|ariel|temas de hoy|minotauro|austral|lunwerg|libros cupula|martinez roca|deusto|peninsula|emece|crossbooks|timun mas|alienta|editorial diana|zenith|penguin|random house|alfaguara|debolsillo|lumen|grijalbo|plaza (y |& )?janes|sudamericana|debate|taurus|reservoir books|montena|nube de tinta|ediciones b|b de bolsillo|b de blok|salamandra|mondadori|aguilar|beascoa|suma de letras|vintage espanol)\b/;

export function normalizeText(text){
 return String(text??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
// Devuelve el nombre del grupo de riesgo que coincide, o null si el texto está limpio.
// ipRisk(título, editorial): el título y la editorial se revisan juntos; los nombres cortos de
// editoriales educativas, sólo en la editorial.
// Para publicar (03/12/2026, fallar cerrado): un libro sin título no se publica nunca. ipRisk sigue devolviendo null con texto
// vacío porque el vigía y las auditorías lo usan para comparar publicaciones, no para autorizarlas.
export function ipRiskToPublish(title,publisher){
 if(!normalizeText(title))return 'sin_titulo';
 return ipRisk(title,publisher);
}
export function ipRisk(title,publisher){
 // Regla de Seba (20/11/2026): una @ en el título, el autor o la editorial deja el libro fuera, sin limpiar nada.
 if(/@/.test([title,publisher].filter(Boolean).join(' ')))return 'arroba';
 const text=normalizeText([title,publisher].filter(Boolean).join(' '));
 if(!text)return null;
 for(const [name,re] of COMPILED)if(re.test(text))return name;
 if(SHORT_PUBLISHERS.test(normalizeText(publisher)))return 'editorial_educativa';
 if(PUBLISHERS_ONLY.test(normalizeText(publisher)))return 'editorial_con_convenio';
 if(GRANDES_GRUPOS.test(normalizeText(publisher)))return 'grupo_editorial_con_tienda';
 return null;
}

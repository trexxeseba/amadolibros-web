/**
 * Títulos que la gente busca en inglés y nosotros tenemos en español
 * («the hunger games» → «los juegos del hambre»). Se usa cuando la búsqueda
 * no encontró nada con las palabras originales. Lo que no está en la lista lo
 * resuelve /api/opciones-exterior, que averigua el título en español.
 */
import { normalizeText } from './catalog-search.js';

const TITULOS = [
    ['hunger games', 'juegos del hambre'],
    ['catching fire', 'en llamas collins'],
    ['mockingjay', 'sinsajo'],
    ['ballad of songbirds and snakes', 'balada de pajaros cantores'],
    ['sunrise on the reaping', 'amanecer en la cosecha'],
    ['little prince', 'principito'],
    ['lord of the rings', 'señor de los anillos'],
    ['the hobbit', 'hobbit'],
    ['harry potter and the', 'harry potter'],
    ['game of thrones', 'juego de tronos'],
    ['fourth wing', 'alas de sangre'],
    ['iron flame', 'alas de hierro'],
    ['onyx storm', 'alas de onix'],
    ['court of thorns and roses', 'corte de rosas y espinas'],
    ['throne of glass', 'trono de cristal'],
    ['to kill a mockingbird', 'matar a un ruiseñor'],
    ['catcher in the rye', 'guardian entre el centeno'],
    ['pride and prejudice', 'orgullo y prejuicio'],
    ['wuthering heights', 'cumbres borrascosas'],
    ['little women', 'mujercitas'],
    ['handmaids tale', 'cuento de la criada'],
    ['green mile', 'milla verde'],
    ['the shining', 'resplandor king'],
    ['pet sematary', 'cementerio de animales'],
    ['one hundred years of solitude', 'cien años de soledad'],
    ['sapiens a brief history', 'sapiens harari'],
    ['atomic habits', 'habitos atomicos'],
    ['rich dad poor dad', 'padre rico padre pobre'],
    ['think and grow rich', 'piense y hagase rico'],
    ['how to win friends', 'como ganar amigos'],
    ['48 laws of power', '48 leyes del poder'],
    ['mans search for meaning', 'hombre en busca de sentido'],
    ['body keeps the score', 'cuerpo lleva la cuenta'],
    ['four agreements', 'cuatro acuerdos'],
    ['the alchemist', 'alquimista coelho'],
    ['the secret history', 'secreto donna tartt'],
    ['the silent patient', 'paciente silencioso'],
    ['the housemaid', 'asistenta mcfadden'],
    ['girl on the train', 'chica del tren'],
    ['book thief', 'ladrona de libros'],
    ['fault in our stars', 'bajo la misma estrella'],
    ['diary of a wimpy kid', 'diario de greg'],
    ['brave new world', 'mundo feliz huxley'],
    ['animal farm', 'rebelion en la granja'],
    ['the metamorphosis', 'metamorfosis kafka'],
    ['crime and punishment', 'crimen y castigo'],
];

/** Título en español para una búsqueda en inglés, o '' si no lo conocemos. */
export function tituloEnEspanol(query) {
    const q = ` ${normalizeText(query).replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
    const hit = TITULOS.find(([ingles]) => q.includes(` ${ingles} `));
    return hit ? hit[1] : '';
}

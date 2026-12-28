// Cada cuánto y cuánto lee el servidor cada librería, según el país. Lo usan el lector (servidor.mjs) y la señal de
// vida del acceso (worker-librerias), que con esto sabe cuándo una librería está atrasada.
// España: hasta 80 minutos cada 6 horas. Argentina: hasta 25 cada 8. Es el mismo ritmo que tienen hoy en GitHub.
export const RITMO = {ES: {minutos: 80, cada_min: 360}, AR: {minutos: 25, cada_min: 480}};
export const ritmoDe = pais => RITMO[pais] ?? RITMO.ES;

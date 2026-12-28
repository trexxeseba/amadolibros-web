// Cada cuánto y cuánto lee el servidor cada librería, según el país. Lo usan el lector (servidor.mjs) y la señal de
// vida del acceso (worker-librerias), que con esto sabe cuándo una librería está atrasada.
// España: hasta 320 minutos cada 6 horas. Argentina: hasta 100 cada 8. Es el ritmo que tenían en GitHub.
export const RITMO = {ES: {minutos: 320, cada_min: 360}, AR: {minutos: 100, cada_min: 480}};
export const ritmoDe = pais => RITMO[pais] ?? RITMO.ES;

// Dónde se lee cada librería. Las que están en esta lista las lee el servidor (scripts/librerias/servidor.mjs) y GitHub las saltea;
// las demás siguen en los horarios de GitHub. Mudar una librería es agregarla acá; volver atrás, sacarla.
// El acceso de Cloudflare (worker-librerias) sólo le da turno al servidor para las de esta lista.
export const EN_SERVIDOR = ['desvan', 'paidos', 'psi', 'guadalquivir', 'mandragora', 'galerna', 'pasaje', 'kier',
  // Las que se publican en Amado Vintage (Seba, 28/12/2026). El control de stock sigue en GitHub y usa lo que se lee acá.
  'marcialpons', 'sanz', 'gestalt', 'libromotor'];

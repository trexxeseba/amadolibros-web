// Preparación de las fotos de la prueba: las transformaciones de los casos «derivados» y el achicado que hace la
// página antes de subir la foto (astro-front/public/buscar-foto.js: lado mayor 1024 px, JPEG calidad 0,82).
import sharp from 'sharp';

export const LADO = 1024;
export const CALIDAD = 82;

const entre = (v, min, max) => Math.min(max, Math.max(min, Number(v)));

/**
 * Aplica en orden los pasos de un caso derivado. Cada paso simula un defecto de la foto que saca una persona:
 * recortar (tapa parcial), rotar, oscurecer (poca luz), desenfocar y achicar (cámara o captura de baja resolución).
 */
export async function transformar(bytes, pasos = []) {
  let actual = await sharp(bytes).rotate().toBuffer();
  for (const paso of pasos || []) {
    const img = sharp(actual);
    const { width, height } = await img.metadata();
    if (paso.op === 'recortar') {
      const left = Math.round(width * entre(paso.izq ?? 0, 0, 0.95));
      const top = Math.round(height * entre(paso.arriba ?? 0, 0, 0.95));
      img.extract({
        left, top,
        width: Math.max(1, Math.min(width - left, Math.round(width * entre(paso.ancho ?? 1, 0.05, 1)))),
        height: Math.max(1, Math.min(height - top, Math.round(height * entre(paso.alto ?? 1, 0.05, 1)))),
      });
    } else if (paso.op === 'rotar') img.rotate(Number(paso.grados) || 0, { background: '#000000' });
    else if (paso.op === 'oscurecer') img.modulate({ brightness: entre(paso.brillo ?? 0.5, 0.05, 1) });
    else if (paso.op === 'desenfocar') img.blur(entre(paso.sigma ?? 2, 0.3, 20));
    else if (paso.op === 'achicar') img.resize(Number(paso.lado) || 400, Number(paso.lado) || 400, { fit: 'inside', withoutEnlargement: true });
    else throw new Error(`transformación desconocida: ${paso.op}`);
    actual = await img.toBuffer();
  }
  return actual;
}

/** El mismo achicado que hace la página: lado mayor a 1024 px sin agrandar, JPEG calidad 82. */
export async function comoProduccion(bytes) {
  const { data, info } = await sharp(bytes).rotate()
    .resize(LADO, LADO, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: CALIDAD })
    .toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(data), ancho: info.width, alto: info.height };
}

/** Tokens que ocupa una imagen según la documentación de visión de Anthropic: ⌈ancho/28⌉ × ⌈alto/28⌉. */
export const tokensDeImagen = (ancho, alto) => Math.ceil(ancho / 28) * Math.ceil(alto / 28);

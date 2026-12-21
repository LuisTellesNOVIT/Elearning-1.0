/**
 * Foto de perfil (P-185 #464; T-89 #465): validación y recorte cuadrado en el navegador antes de
 * subirla con POST /me/foto. La API vuelve a validar el tipo real y el tamaño.
 */

/** Mismo texto que la API (P-185): JPG o PNG de hasta 5 MB. */
export const MENSAJE_FOTO_INVALIDA = 'La foto debe ser JPG o PNG de hasta 5 MB.';
export const LIMITE_FOTO_BYTES = 5 * 1024 * 1024;
/** Lado máximo de la foto recortada, en px. */
export const LADO_MAXIMO = 512;

/** null si el archivo sirve; si no, el mensaje de P-185. */
export function errorDeFoto(archivo: { type: string; size: number }): string | null {
  const tipoValido = archivo.type === 'image/jpeg' || archivo.type === 'image/png';
  return tipoValido && archivo.size > 0 && archivo.size <= LIMITE_FOTO_BYTES
    ? null
    : MENSAJE_FOTO_INVALIDA;
}

export interface Recorte {
  /** Desde dónde se toma el cuadrado de la imagen original. */
  x: number;
  y: number;
  lado: number;
  /** Lado de la foto que se guarda (hasta 512 px). */
  salida: number;
}

/** Cuadrado centrado del lado más corto, reducido a 512 px como máximo. */
export function recorteCentrado(ancho: number, alto: number): Recorte {
  const lado = Math.min(ancho, alto);
  return {
    x: Math.round((ancho - lado) / 2),
    y: Math.round((alto - lado) / 2),
    lado,
    salida: Math.min(LADO_MAXIMO, lado),
  };
}

/** Lee la imagen del archivo, la recorta en cuadrado al centro y la devuelve como JPG. */
export async function recortarFoto(archivo: Blob): Promise<Blob> {
  const url = URL.createObjectURL(archivo);
  try {
    const imagen = new Image();
    imagen.decoding = 'async';
    imagen.src = url;
    await imagen.decode();
    const r = recorteCentrado(imagen.naturalWidth, imagen.naturalHeight);
    if (r.lado === 0) throw new Error('Imagen vacía.');
    const lienzo = document.createElement('canvas');
    lienzo.width = r.salida;
    lienzo.height = r.salida;
    const contexto = lienzo.getContext('2d');
    if (contexto === null) throw new Error('Sin canvas.');
    // Fondo blanco: un PNG con transparencia no queda negro al pasar a JPG.
    contexto.fillStyle = '#fff';
    contexto.fillRect(0, 0, r.salida, r.salida);
    contexto.drawImage(imagen, r.x, r.y, r.lado, r.lado, 0, 0, r.salida, r.salida);
    return await new Promise<Blob>((resolver, rechazar) => {
      lienzo.toBlob(
        (blob) => {
          if (blob) resolver(blob);
          else rechazar(new Error('No se pudo crear la foto.'));
        },
        'image/jpeg',
        0.88,
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

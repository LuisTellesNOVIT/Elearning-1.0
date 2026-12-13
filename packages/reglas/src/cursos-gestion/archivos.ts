import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Archivos del editor de cursos (HU-A03, #67): límites de RN-CUR-06 y portada de RN-CUR-03.
 *
 * Tipos de subida: los de RN-CUR-06 (video, pdf, presentacion, scorm), la portada (RN-CUR-03) y los
 * materiales de apoyo (imagen y otro, RN-CUR-09). Los límites de imagen y otro no están en la
 * especificación: se propone 5 MB (como la portada) y 50 MB (como el PDF) en la pregunta de HU-A03.
 */
export type TipoSubida = 'video' | 'pdf' | 'presentacion' | 'scorm' | 'portada' | 'imagen' | 'otro';

export const TIPOS_SUBIDA: readonly TipoSubida[] = [
  'video',
  'pdf',
  'presentacion',
  'scorm',
  'portada',
  'imagen',
  'otro',
];

/** Valor de `recurso.tipo` (enum recurso_tipo) de cada tipo de subida. */
export const RECURSO_TIPO_DE: Readonly<
  Record<TipoSubida, 'video' | 'pdf' | 'imagen' | 'scorm' | 'otro'>
> = {
  video: 'video',
  pdf: 'pdf',
  presentacion: 'otro',
  scorm: 'scorm',
  portada: 'imagen',
  imagen: 'imagen',
  otro: 'otro',
};

const MB = 1024 * 1024;

/** RN-CUR-06 · Máximo en MB por tipo (video 2 GB = 2048 MB, CP-CUR-02). */
export const MAXIMO_MB: Readonly<Record<TipoSubida, number>> = {
  video: 2048,
  pdf: 50,
  presentacion: 100,
  scorm: 500,
  portada: 5,
  imagen: 5,
  otro: 50,
};

/** Tipos MIME admitidos por tipo de subida. */
export const MIMES: Readonly<Record<TipoSubida, readonly string[]>> = {
  video: ['video/mp4'],
  pdf: ['application/pdf'],
  presentacion: [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'application/pdf',
  ],
  scorm: ['application/zip', 'application/x-zip-compressed'],
  portada: ['image/jpeg', 'image/png', 'image/webp'],
  imagen: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  otro: [
    'application/pdf',
    'application/zip',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'image/jpeg',
    'image/png',
    'image/webp',
  ],
};

/** RN-CUR-06 · «El archivo supera el máximo de N MB.» (413). */
export function mensajeArchivoGrande(maximoMb: number): string {
  return `El archivo supera el máximo de ${maximoMb} MB.`;
}

/** Propuestos (RN-CUR-03 fija los requisitos, no los textos). */
export const MENSAJES_PORTADA = {
  formato: 'La portada debe ser una imagen JPG, PNG o WebP.',
  tamano: 'La portada no puede pesar más de 5 MB.',
  dimensiones: 'La portada debe medir al menos 1280×720 píxeles.',
} as const;

/** Propuestos. */
export const MENSAJES_FORMATO: Readonly<Record<Exclude<TipoSubida, 'portada'>, string>> = {
  video: 'El video debe ser un archivo MP4 (H.264).',
  pdf: 'El archivo debe ser un PDF.',
  presentacion: 'La presentación debe ser PPTX, PPT o PDF.',
  scorm: 'El paquete SCORM debe ser un archivo ZIP con imsmanifest.xml.',
  imagen: 'La imagen debe ser JPG, PNG, WebP o GIF.',
  otro: 'Ese tipo de archivo no está permitido como material.',
};

export const MENSAJE_ARCHIVO_VACIO = 'El archivo está vacío.';

export interface ArchivoDeclarado {
  tipo: TipoSubida;
  mime: string;
  bytes: number;
}

/**
 * RN-CUR-06 y RN-CUR-03 · Tipo y tamaño de un archivo antes o después de subirlo. El exceso de
 * tamaño es 413 ARCHIVO_GRANDE, salvo la portada, que RN-CUR-03 responde con 422.
 */
export function validarArchivo(a: ArchivoDeclarado): Resultado<true> {
  const mime = a.mime.trim().toLowerCase();
  if (!MIMES[a.tipo].includes(mime)) {
    return fallo({
      regla: a.tipo === 'portada' ? 'RN-CUR-03' : 'RN-CUR-06',
      codigo: 'VALIDACION',
      mensaje: a.tipo === 'portada' ? MENSAJES_PORTADA.formato : MENSAJES_FORMATO[a.tipo],
    });
  }
  if (!Number.isSafeInteger(a.bytes) || a.bytes <= 0) {
    return fallo({ regla: 'RN-CUR-06', codigo: 'VALIDACION', mensaje: MENSAJE_ARCHIVO_VACIO });
  }
  const maximo = MAXIMO_MB[a.tipo];
  if (a.bytes > maximo * MB) {
    if (a.tipo === 'portada') {
      return fallo({ regla: 'RN-CUR-03', codigo: 'VALIDACION', mensaje: MENSAJES_PORTADA.tamano });
    }
    return fallo({
      regla: 'RN-CUR-06',
      codigo: 'ARCHIVO_GRANDE',
      mensaje: mensajeArchivoGrande(maximo),
    });
  }
  return exito(true);
}

export interface Dimensiones {
  ancho: number;
  alto: number;
}

/** Recorte centrado a 16:9 dentro de la imagen (RN-CUR-03, «se recorta»). */
export interface Recorte extends Dimensiones {
  x: number;
  y: number;
}

/** RN-CUR-03 · Mínimo 1280×720. */
export function validarDimensionesPortada(d: Dimensiones | null): Resultado<Recorte> {
  if (d === null) {
    return fallo({ regla: 'RN-CUR-03', codigo: 'VALIDACION', mensaje: MENSAJES_PORTADA.formato });
  }
  if (d.ancho < 1280 || d.alto < 720) {
    return fallo({
      regla: 'RN-CUR-03',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_PORTADA.dimensiones,
    });
  }
  return exito(recorte16x9(d));
}

/** Mayor rectángulo 16:9 centrado en la imagen. */
export function recorte16x9(d: Dimensiones): Recorte {
  if (d.ancho * 9 > d.alto * 16) {
    const ancho = Math.floor((d.alto * 16) / 9);
    return { x: Math.floor((d.ancho - ancho) / 2), y: 0, ancho, alto: d.alto };
  }
  const alto = Math.floor((d.ancho * 9) / 16);
  return { x: 0, y: Math.floor((d.alto - alto) / 2), ancho: d.ancho, alto };
}

/**
 * Formato y dimensiones de una imagen leyendo su cabecera (JPEG, PNG y WebP). `null` si no es
 * ninguno de esos formatos o la cabecera está dañada. No depende del MIME que declaró el navegador.
 */
export function leerDimensionesImagen(
  b: Uint8Array,
): (Dimensiones & { formato: 'jpeg' | 'png' | 'webp' }) | null {
  const u16be = (i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
  const u16le = (i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
  const u24le = (i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16);
  const u32be = (i: number) =>
    (((b[i] ?? 0) << 24) >>> 0) +
    ((b[i + 1] ?? 0) << 16) +
    ((b[i + 2] ?? 0) << 8) +
    (b[i + 3] ?? 0);
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

  // PNG: firma de 8 bytes y el bloque IHDR con ancho y alto.
  if (b.length >= 24 && ascii(1, 3) === 'PNG' && ascii(12, 4) === 'IHDR') {
    return { formato: 'png', ancho: u32be(16), alto: u32be(20) };
  }
  // WebP: RIFF....WEBP y el bloque VP8, VP8L o VP8X.
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const bloque = ascii(12, 4);
    if (bloque === 'VP8X') return { formato: 'webp', ancho: u24le(24) + 1, alto: u24le(27) + 1 };
    if (bloque === 'VP8 ') {
      return { formato: 'webp', ancho: u16le(26) & 0x3fff, alto: u16le(28) & 0x3fff };
    }
    if (bloque === 'VP8L') {
      const v = (b[21] ?? 0) | ((b[22] ?? 0) << 8) | ((b[23] ?? 0) << 16) | ((b[24] ?? 0) << 24);
      return { formato: 'webp', ancho: (v & 0x3fff) + 1, alto: ((v >>> 14) & 0x3fff) + 1 };
    }
    return null;
  }
  // JPEG: recorre los segmentos hasta un SOFn.
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marca = b[i + 1] ?? 0;
      if (marca === 0xd8 || (marca >= 0xd0 && marca <= 0xd7) || marca === 0x01) {
        i += 2;
        continue;
      }
      const largo = u16be(i + 2);
      const esSof = marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca);
      if (esSof) return { formato: 'jpeg', alto: u16be(i + 5), ancho: u16be(i + 7) };
      i += 2 + largo;
    }
    return null;
  }
  return null;
}

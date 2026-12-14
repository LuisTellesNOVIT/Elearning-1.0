import { leerDimensionesImagen } from '../cursos-gestion/archivos.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Personalización de la empresa (HU-A13, #83; DF §5.13): parámetros de RN-ORG-06 y marca de
 * RN-ORG-07 (logo y nombre visible del portal, decisión #42; logo según P-117, #216).
 *
 * Los textos de vigencia, alerta y nombre del portal no están en la especificación: se aplica la
 * propuesta de P-141 (#269). El de la nota mínima es el de RN-EVA-04.
 */

/** RN-ORG-06. */
export const LIMITES_EMPRESA = {
  notaMinima: 11,
  notaMaxima: 20,
  vigenciaMinima: 6,
  vigenciaMaxima: 36,
  alertaMinima: 7,
  alertaMaxima: 90,
  /** RN-ORG-07, decisión #42. */
  nombrePortalMaximo: 60,
} as const;

export const MENSAJES_EMPRESA = {
  /** RN-EVA-04 (decisión #176): el mismo rango que RN-ORG-06. */
  notaMinima: 'La nota mínima debe estar entre 11.0 y 20.0, con un decimal como máximo.',
  /** P-141 (#269). */
  vigencia: 'La vigencia del certificado debe ser de 6 a 36 meses.',
  /** P-141 (#269). */
  alerta: 'Los días de alerta deben ser de 7 a 90.',
  /** P-141 (#269). */
  nombrePortal: 'Usa hasta 60 caracteres.',
  nombrePortalTexto: 'Debe ser un texto.',
  logoReferencia: 'Debe ser un identificador válido.',
} as const;

/** Campos que la personalización puede cambiar (columnas de `empresa`). */
export interface ConfiguracionEmpresa {
  nota_minima: number;
  vigencia_certificado_meses: number;
  alerta_vencimiento_dias: number;
  /** Nulo: se muestra la razón social (RN-ORG-07). */
  nombre_portal: string | null;
}

/** Lo que llega en el cuerpo de PATCH /empresas/{id}; se valida aquí, no en el DTO. */
export interface EntradaConfiguracionEmpresa {
  nota_minima?: unknown;
  vigencia_certificado_meses?: unknown;
  alerta_vencimiento_dias?: unknown;
  nombre_portal?: unknown;
}

export interface ErrorConfiguracionEmpresa {
  campo: keyof ConfiguracionEmpresa;
  regla: 'RN-ORG-06' | 'RN-ORG-07';
  mensaje: string;
}

export type ValidacionConfiguracionEmpresa =
  | { ok: true; cambios: Partial<ConfiguracionEmpresa> }
  | { ok: false; errores: ErrorConfiguracionEmpresa[] };

const esEntero = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** ¿Tiene a lo más un decimal? 14.5 sí; 14.55 no. Tolera el error de coma flotante. */
const unDecimal = (v: number): boolean => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9;

/**
 * RN-ORG-06 y RN-ORG-07 · Valida solo los campos que llegan (PATCH). Si alguno falla no se cambia
 * nada: devuelve todos los errores juntos. El nombre del portal se guarda sin espacios a los lados;
 * vacío o nulo queda nulo (se muestra la razón social).
 */
export function validarConfiguracionEmpresa(
  entrada: EntradaConfiguracionEmpresa,
): ValidacionConfiguracionEmpresa {
  const L = LIMITES_EMPRESA;
  const errores: ErrorConfiguracionEmpresa[] = [];
  const cambios: Partial<ConfiguracionEmpresa> = {};

  const nota = entrada.nota_minima;
  if (nota !== undefined) {
    if (
      typeof nota !== 'number' ||
      !Number.isFinite(nota) ||
      nota < L.notaMinima ||
      nota > L.notaMaxima ||
      !unDecimal(nota)
    ) {
      errores.push({
        campo: 'nota_minima',
        regla: 'RN-ORG-06',
        mensaje: MENSAJES_EMPRESA.notaMinima,
      });
    } else {
      cambios.nota_minima = Math.round(nota * 10) / 10;
    }
  }

  const vigencia = entrada.vigencia_certificado_meses;
  if (vigencia !== undefined) {
    if (!esEntero(vigencia) || vigencia < L.vigenciaMinima || vigencia > L.vigenciaMaxima) {
      errores.push({
        campo: 'vigencia_certificado_meses',
        regla: 'RN-ORG-06',
        mensaje: MENSAJES_EMPRESA.vigencia,
      });
    } else {
      cambios.vigencia_certificado_meses = vigencia;
    }
  }

  const alerta = entrada.alerta_vencimiento_dias;
  if (alerta !== undefined) {
    if (!esEntero(alerta) || alerta < L.alertaMinima || alerta > L.alertaMaxima) {
      errores.push({
        campo: 'alerta_vencimiento_dias',
        regla: 'RN-ORG-06',
        mensaje: MENSAJES_EMPRESA.alerta,
      });
    } else {
      cambios.alerta_vencimiento_dias = alerta;
    }
  }

  const nombre = entrada.nombre_portal;
  if (nombre !== undefined) {
    if (nombre !== null && typeof nombre !== 'string') {
      errores.push({
        campo: 'nombre_portal',
        regla: 'RN-ORG-07',
        mensaje: MENSAJES_EMPRESA.nombrePortalTexto,
      });
    } else {
      const limpio = (nombre ?? '').trim();
      // Se cuentan caracteres, no unidades UTF-16 (una tilde o un emoji cuentan como uno).
      if (Array.from(limpio).length > L.nombrePortalMaximo) {
        errores.push({
          campo: 'nombre_portal',
          regla: 'RN-ORG-07',
          mensaje: MENSAJES_EMPRESA.nombrePortal,
        });
      } else {
        cambios.nombre_portal = limpio === '' ? null : limpio;
      }
    }
  }

  return errores.length > 0 ? { ok: false, errores } : { ok: true, cambios };
}

// ── Logo de la empresa (RN-ORG-07, P-117 #216) ──────────────────────────────

const MB = 1024 * 1024;

export const LIMITES_LOGO = {
  bytes: 1 * MB,
  ladoMinimo: 64,
  ladoMaximo: 2000,
} as const;

/** PNG, JPG o WebP; sin SVG ni GIF (P-117). */
export const MIMES_LOGO = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type MimeLogo = (typeof MIMES_LOGO)[number];

/** Extensión de la clave del archivo según el tipo real. */
export const EXTENSION_LOGO: Readonly<Record<MimeLogo, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/** RN-ORG-07 (P-117, #216), 422 VALIDACION. */
export const MENSAJES_LOGO = {
  formato: 'Sube un PNG, JPG o WebP.',
  tamano: 'El logo debe pesar hasta 1 MB.',
  dimensiones: 'El logo debe medir entre 64 y 2,000 píxeles por lado.',
} as const;

const errorLogo = (mensaje: string) => fallo({ regla: 'RN-ORG-07', codigo: 'VALIDACION', mensaje });

/**
 * RN-ORG-07 · Tipo y tamaño que declara el navegador al pedir la subida. Devuelve el MIME
 * normalizado. El tamaño en exceso es 422 (no 413), como dice P-117.
 */
export function validarLogoDeclarado(a: { mime: string; bytes: number }): Resultado<MimeLogo> {
  const mime = a.mime.trim().toLowerCase();
  if (!(MIMES_LOGO as readonly string[]).includes(mime)) return errorLogo(MENSAJES_LOGO.formato);
  if (!Number.isSafeInteger(a.bytes) || a.bytes <= 0 || a.bytes > LIMITES_LOGO.bytes) {
    return errorLogo(MENSAJES_LOGO.tamano);
  }
  return exito(mime as MimeLogo);
}

const FORMATO_A_MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;

/**
 * RN-ORG-07 · Revisa el archivo subido: el tipo real (por su cabecera, no por la extensión ni por el
 * MIME declarado), el peso y que cada lado mida de 64 a 2,000 px. Un SVG, un PDF renombrado a .png o
 * una imagen dañada no son PNG, JPG ni WebP.
 */
export function validarLogoContenido(
  contenido: Uint8Array,
  mimeDeclarado?: string,
): Resultado<{ mime: MimeLogo; ancho: number; alto: number }> {
  const imagen = leerDimensionesImagen(contenido);
  if (imagen === null) return errorLogo(MENSAJES_LOGO.formato);
  const mime = FORMATO_A_MIME[imagen.formato];
  if (mimeDeclarado !== undefined && mimeDeclarado.trim().toLowerCase() !== mime) {
    return errorLogo(MENSAJES_LOGO.formato);
  }
  if (contenido.length > LIMITES_LOGO.bytes) return errorLogo(MENSAJES_LOGO.tamano);
  const lado = (n: number) => n >= LIMITES_LOGO.ladoMinimo && n <= LIMITES_LOGO.ladoMaximo;
  if (!lado(imagen.ancho) || !lado(imagen.alto)) return errorLogo(MENSAJES_LOGO.dimensiones);
  return exito({ mime, ancho: imagen.ancho, alto: imagen.alto });
}

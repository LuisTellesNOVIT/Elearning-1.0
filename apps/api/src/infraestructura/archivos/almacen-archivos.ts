/**
 * Almacenamiento de archivos (videos, PDF, SCORM, certificados, exportaciones).
 * Los archivos nunca son públicos: se leen con URLs firmadas de 15 minutos
 * (03-modelo-de-datos.md §1, «Archivos»).
 */
export interface AlmacenArchivos {
  guardar(clave: string, contenido: Uint8Array, tipoContenido: string): Promise<void>;
  /** Devuelve el contenido o `null` si no existe. */
  leer(clave: string): Promise<Buffer | null>;
  existe(clave: string): Promise<boolean>;
  eliminar(clave: string): Promise<void>;
  urlFirmada(clave: string, segundos?: number): Promise<string>;
}

export const ALMACEN_ARCHIVOS = Symbol('ALMACEN_ARCHIVOS');

/** Vigencia por defecto de las URLs firmadas: 15 minutos. */
export const VIGENCIA_URL_SEGUNDOS = 15 * 60;

const PATRON_CLAVE = /^[A-Za-z0-9!_.*'()-]+(\/[A-Za-z0-9!_.*'()-]+)*$/;

/**
 * Claves tipo «empresas/<id>/certificados/archivo.pdf». Se rechazan rutas absolutas,
 * segmentos «.» o «..» y caracteres fuera del conjunto seguro de S3.
 */
export function validarClave(clave: string): void {
  const segmentos = clave.split('/');
  if (
    clave.length === 0 ||
    clave.length > 1024 ||
    !PATRON_CLAVE.test(clave) ||
    segmentos.some((s) => s === '.' || s === '..')
  ) {
    throw new Error(`Clave de archivo inválida: «${clave}».`);
  }
}

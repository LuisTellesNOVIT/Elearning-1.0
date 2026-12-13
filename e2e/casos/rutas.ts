import { resolve } from 'node:path';

/** Los .feature son parte de la especificación: se leen desde ahí y no se copian ni editan. */
export const CARPETA_FEATURES = resolve(
  import.meta.dirname,
  '../../docs/especificacion/especificacion/gherkin',
);

/** Datos locales de las pruebas e2e (ignorados por git). */
export const CARPETA_LOCAL = resolve(import.meta.dirname, '../.local');

/** Correos que la API guarda como JSON durante las pruebas e2e (CORREO_DRIVER=local). */
export const CARPETA_CORREOS = resolve(CARPETA_LOCAL, 'correos-e2e');

/** Salida de la API durante la e2e: CP-SEG-11 comprueba que no registre contraseñas. */
export const ARCHIVO_LOG_API = resolve(CARPETA_LOCAL, 'api.log');

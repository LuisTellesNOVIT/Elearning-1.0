import { resolve } from 'node:path';

/** Los .feature son parte de la especificación: se leen desde ahí y no se copian ni editan. */
export const CARPETA_FEATURES = resolve(
  import.meta.dirname,
  '../../docs/especificacion/especificacion/gherkin',
);

/** Correos que la API guarda como JSON durante las pruebas e2e (CORREO_DRIVER=local). */
export const CARPETA_CORREOS = resolve(import.meta.dirname, '../.local/correos');

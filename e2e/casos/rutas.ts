import { resolve } from 'node:path';

/** Los .feature son parte de la especificación: se leen desde ahí y no se copian ni editan. */
export const CARPETA_FEATURES = resolve(
  import.meta.dirname,
  '../../docs/especificacion/especificacion/gherkin',
);

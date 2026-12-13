// Genera src/certificacion/certificados/recursos-pdf.ts (HU-T08, #70): las fuentes Roboto (RN-CER-01,
// decisión #28) y el logo de FeSeguros embebidos en base64, para que la API arme el PDF igual en
// local, en Vercel y en AWS sin depender de archivos sueltos en el paquete desplegado.
// Uso: node scripts/generar-recursos-certificado.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const requerir = createRequire(import.meta.url);
const raiz = fileURLToPath(new URL('..', import.meta.url));
const b64 = (ruta) => readFileSync(ruta).toString('base64');
const fuente = (peso) =>
  requerir.resolve(`@fontsource/roboto/files/roboto-latin-${peso}-normal.woff`);
const logo = `${raiz}../web/public/marca/feseguros-logo.png`;

const contenido = `// Generado con scripts/generar-recursos-certificado.mjs. No se edita a mano: recursos-pdf.test.ts
// exige que coincida con @fontsource/roboto y con apps/web/public/marca/feseguros-logo.png.

/** Roboto 400 (latín), WOFF de @fontsource/roboto (SIL Open Font License 1.1). */
export const ROBOTO_400_BASE64 =
  '${b64(fuente(400))}';

/** Roboto 700 (latín), WOFF de @fontsource/roboto (SIL Open Font License 1.1). */
export const ROBOTO_700_BASE64 =
  '${b64(fuente(700))}';

/** Logo de FeSeguros (apps/web/public/marca/feseguros-logo.png). */
export const LOGO_FESEGUROS_BASE64 =
  '${b64(logo)}';
`;
writeFileSync(`${raiz}src/certificacion/certificados/recursos-pdf.ts`, contenido);

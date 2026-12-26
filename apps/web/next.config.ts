import type { NextConfig } from 'next';

/**
 * La web llama a la API en el mismo dominio, con rutas relativas `/v1/...` (sin CORS y con las
 * cookies del refresh en el mismo sitio). En Vercel lo resuelve el `vercel.json` de la raíz
 * (Services: `/v1/*` va al servicio «api»). En local, este rewrite reenvía `/v1/*` a la API.
 * El código de servidor usa `process.env.API_URL` (binding de Vercel; en local, la API local).
 */
const URL_API_LOCAL = process.env.API_URL ?? 'http://localhost:4000';

/**
 * Las páginas de la web solo se pueden mostrar dentro de un marco de la propia web (sugerencia de
 * la revisión de calidad de la etapa 1, #94; T-21 #189): otro sitio no puede enmarcarlas para
 * engañar al trabajador con clics encima (clickjacking). `X-Frame-Options` cubre navegadores sin
 * CSP nivel 2. Se excluye `/v1/*`: es la API (en Vercel la sirve otro servicio), y el contenido SCORM
 * aislado ya lleva su propia CSP `sandbox` que no se debe mezclar con otra.
 */
const CABECERAS_MARCO = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
];

/**
 * El formulario de leads (HU-S03 #92, decisión #46) se inserta con un iframe en el sitio de FeSeguros
 * (confiaenfeseguros.com.pe y feseguros.pe): solo esos orígenes pueden enmarcarlo. `LEADS_MARCO_ORIGENES` los
 * cambia (separados por espacios). Sin `X-Frame-Options`: no admite una lista de orígenes y los
 * navegadores sin CSP nivel 2 ya no se usan.
 */
const ORIGENES_MARCO_LEADS =
  process.env.LEADS_MARCO_ORIGENES?.trim() ||
  'https://confiaenfeseguros.com.pe https://*.confiaenfeseguros.com.pe https://feseguros.pe https://*.feseguros.pe';
const CABECERAS_MARCO_LEADS = [
  { key: 'Content-Security-Policy', value: `frame-ancestors 'self' ${ORIGENES_MARCO_LEADS}` },
];

const configuracion: NextConfig = {
  reactStrictMode: true,
  // P-150 (#303): en Vercel la pantalla limita la lista firmada de una charla a 4,5 MB hasta #98.
  env: { NEXT_PUBLIC_EN_VERCEL: process.env.VERCEL ? '1' : '' },
  poweredByHeader: false,
  headers() {
    return Promise.resolve([
      { source: '/((?!v1/|formulario-leads$).*)', headers: CABECERAS_MARCO },
      { source: '/formulario-leads', headers: CABECERAS_MARCO_LEADS },
    ]);
  },
  // En local y en la CI los archivos se suben por este rewrite a la API (ARCHIVOS_DRIVER=local); el
  // límite de 10 MB de Next cortaba el cuerpo de un ZIP SCORM o un video más grande y la subida no
  // terminaba (CP-CUR-14, T-53 #372). Se admite hasta el máximo de RN-CUR-06 (video, 2048 MB). En
  // Vercel no aplica: el archivo va directo a Vercel Blob.
  experimental: {
    proxyClientMaxBodySize: '2049mb',
    inlineCss: true,
    // T-98 (#485, P-173): con `inlineCss` y el modo por defecto, Turbopack juntaba el CSS de casi
    // todas las pantallas (portal, admin y consola) en un archivo de ~119 KB que iba dos veces en el
    // HTML de cada pantalla, y la precarga empezaba después de ese <style>. Por grafo, cada pantalla
    // lleva solo los estilos de los módulos que usa: `requestCost` bajo porque con `inlineCss` el CSS
    // no cuesta solicitudes, y `weightDistribution` 1 para que una pantalla pequeña no cargue estilos
    // ajenos. El orden de los estilos se mantiene (el algoritmo respeta el orden de importación).
    cssChunking: { type: 'graph', requestCost: 1000, weightDistribution: 1 },
    // Bug #400 (§11, 3G): en 3G cada archivo cuesta más de medio segundo de latencia, así que las
    // pantallas del trabajador se empaquetan en menos archivos de JavaScript.
    turbopackChunking: {
      priorityRoutes: [/^\/(inicio|mis-cursos|certificados|ingresar)$/, /^\/cursos\//, /^\/a\//],
      requestCost: 300_000,
      minChunkSize: 60_000,
    },
  },
  rewrites() {
    if (process.env.VERCEL) return Promise.resolve([]);
    return Promise.resolve([{ source: '/v1/:ruta*', destination: `${URL_API_LOCAL}/v1/:ruta*` }]);
  },
};

export default configuracion;

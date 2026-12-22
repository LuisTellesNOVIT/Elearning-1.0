import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';
import { JWT_SECRETO_E2E } from './casos/datos-acceso.js';
import { CLAVE_CIFRADO_E2E, TOTP_CLAVE_E2E } from './casos/datos-integraciones.js';
import { ETIQUETA_REEMPLAZADO } from './casos/evaluar.js';
import { DIRECTORIO_ARCHIVOS } from './casos/datos-reproductor.js';
import { CREDENCIALES_SSO_E2E, URL_OIDC } from './casos/datos-sso.js';
import {
  ARCHIVO_DNS,
  ARCHIVO_LOG_API,
  CARPETA_CORREOS,
  CARPETA_EMIFAST,
  CARPETA_FEATURES,
  CARPETA_LOCAL,
  CARPETA_WHATSAPP,
} from './casos/rutas.js';

const URL_WEB = process.env.E2E_URL_WEB ?? 'http://localhost:3000';
const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';

// En local usa el Google Chrome instalado y no descarga nada. La CI define
// E2E_NAVEGADOR=chromium para usar el Chromium de la versión exacta de Playwright.
const navegador = {
  ...devices['Desktop Chrome'],
  channel: process.env.E2E_NAVEGADOR === 'chromium' ? undefined : 'chrome',
};

// T-66 (#385, §11): pruebas del trabajador en Google Chrome, Microsoft Edge, Firefox y WebKit (el
// motor de Safari), además del Chromium de Playwright. Solo con E2E_NAVEGADORES_EXTRA=1, porque
// necesitan esos navegadores instalados (`playwright install firefox webkit`, y Chrome y Edge del sistema); los
// corre el flujo «Navegadores» de la CI.
const PRUEBAS_TRABAJADOR = [
  'humo',
  'acceso',
  'activacion',
  'inicio',
  'cursos-trabajador',
  'detalle-curso',
  'reproductor',
  'rendir-evaluacion',
  'certificados',
].map((nombre) => `**/${nombre}.spec.ts`);
const navegadoresExtra =
  process.env.E2E_NAVEGADORES_EXTRA === '1'
    ? [
        // Google Chrome y Microsoft Edge estables (la CI de «Verificar» usa el Chromium de Playwright).
        { nombre: 'chrome', dispositivo: { ...devices['Desktop Chrome'], channel: 'chrome' } },
        { nombre: 'edge', dispositivo: { ...devices['Desktop Edge'], channel: 'msedge' } },
        { nombre: 'firefox', dispositivo: devices['Desktop Firefox'] },
        { nombre: 'webkit', dispositivo: devices['Desktop Safari'] },
        // Firefox no emula móviles (isMobile); WebKit sí, como Safari de iPhone.
        { nombre: 'webkit-iphone', dispositivo: devices['iPhone 13'] },
      ].map(({ nombre, dispositivo }) => ({
        name: nombre,
        testDir: './pruebas',
        testMatch: PRUEBAS_TRABAJADOR,
        use: dispositivo,
      }))
    : [];

// T-66 (#385, §11): mediciones de rendimiento (red 3G) y escala (lote de Emifast). Solo con
// E2E_RENDIMIENTO=1 y contra una base propia: generan miles de filas (rendimiento/LEEME.md).
const rendimiento =
  process.env.E2E_RENDIMIENTO === '1'
    ? [{ name: 'rendimiento', testDir: './rendimiento', use: navegador, fullyParallel: false }]
    : [];

// `bddgen` convierte los .feature en pruebas. Los escenarios con pasos sin escribir se
// marcan como omitidos, y `casos/reporte.ts` los cuenta como pendientes.
const casosCp = defineBddConfig({
  featuresRoot: CARPETA_FEATURES,
  features: `${CARPETA_FEATURES}/*.feature`,
  steps: 'casos/pasos/*.ts',
  outputDir: '.features-gen',
  language: 'es',
  missingSteps: 'skip-scenario',
  // Un caso reemplazado por otro no se ejecuta ni se cuenta (casos/evaluar.ts, T-58 #377).
  tags: `not ${ETIQUETA_REEMPLAZADO}`,
});

// Levanta la web y la API ya compiladas (`pnpm e2e` en la raíz compila antes).
const INICIO_API = process.env.E2E_API_VERCEL
  ? 'pnpm --filter @novit/api exec node salida-vercel/main.js'
  : 'pnpm --filter @novit/api start';

export default defineConfig({
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Con los navegadores extra o las mediciones (T-66 #385) corre solo una parte: sin el resumen de
  // casos CP, que en la CI exige todos.
  reporter:
    navegadoresExtra.length > 0 || rendimiento.length > 0
      ? [['list']]
      : [['list'], ['./casos/reporte.ts']],
  use: {
    baseURL: URL_WEB,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'escritorio', testDir: './pruebas', use: navegador },
    {
      name: 'movil-360',
      testDir: './pruebas',
      use: { ...navegador, viewport: { width: 360, height: 740 } },
    },
    { name: 'casos-cp', testDir: casosCp, use: navegador },
    ...navegadoresExtra,
    ...rendimiento,
  ],
  webServer: [
    {
      // La salida se copia a ARCHIVO_LOG_API, que revisa CP-SEG-11 (#59).
      // T-119 (#528): con E2E_API_VERCEL=1 corre el paquete que se publica en Vercel (empaquetar:vercel).
      command: `mkdir -p '${CARPETA_LOCAL}' && ${INICIO_API} 2>&1 | tee '${ARCHIVO_LOG_API}'`,
      url: `${URL_API}/v1/salud`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        APP_ENTORNO: 'local',
        API_PUERTO: new URL(URL_API).port,
        // Las URL firmadas del Excel de errores (#60) apuntan a esta API.
        API_URL_PUBLICA: URL_API,
        COLAS_DRIVER: 'local',
        ARCHIVOS_DRIVER: 'local',
        // Los pasos del reproductor (#65) guardan ahí los videos, PDF y paquetes SCORM de prueba.
        ARCHIVOS_LOCAL_DIRECTORIO: DIRECTORIO_ARCHIVOS,
        CORREO_DRIVER: 'local',
        // Casos CP: la base de pruebas (la de la CI o una temporal local, nunca la de Neon del .env),
        // y la carpeta de correos (códigos 2FA, enlaces) que leen los pasos para iniciar sesión (#139).
        ...(process.env.DATABASE_URL ? { DATABASE_URL: process.env.DATABASE_URL } : {}),
        CORREO_LOCAL_DIRECTORIO: CARPETA_CORREOS,
        // Los pasos firman tokens vencidos con el mismo secreto (CP-SEG-12). Solo para pruebas.
        JWT_SECRETO: JWT_SECRETO_E2E,
        // Los enlaces de recuperación apuntan a la web de la e2e (CP-SEG-21).
        WEB_ORIGEN: URL_WEB,
        // HU-S04 (#75): claves de cifrado de prueba (los pasos leen las claves y fijan el TOTP),
        // WhatsApp simulado y registros DNS del correo en un archivo. Solo para pruebas.
        SECRETOS_CLAVE_CIFRADO: CLAVE_CIFRADO_E2E,
        TOTP_CLAVE_CIFRADO: TOTP_CLAVE_E2E,
        WHATSAPP_DRIVER: 'local',
        WHATSAPP_LOCAL_DIRECTORIO: CARPETA_WHATSAPP,
        DNS_DRIVER: 'local',
        DNS_LOCAL_ARCHIVO: ARCHIVO_DNS,
        // HU-E01 (#76): los retornos a Emifast se guardan como JSON, sin red. Solo para pruebas.
        EMIFAST_DRIVER: 'local',
        EMIFAST_LOCAL_DIRECTORIO: CARPETA_EMIFAST,
        // T-56 (#375): Microsoft y Google son el proveedor OIDC simulado de abajo. La API solo lo
        // acepta con APP_ENTORNO=local, fuera de Vercel y en localhost. Solo para pruebas.
        SSO_OIDC_SIMULADO_URL: URL_OIDC,
        ...CREDENCIALES_SSO_E2E,
      },
    },
    {
      // Proveedor OIDC simulado (CP-SEG-14, 15 y 18; T-56 #375): un proceso de Node, sin Docker.
      command: 'node casos/oidc-simulado.ts',
      url: `${URL_OIDC}/salud`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: { OIDC_SIMULADO_PUERTO: new URL(URL_OIDC).port, ...CREDENCIALES_SSO_E2E },
    },
    {
      command: `pnpm --filter @novit/web exec next start --port ${new URL(URL_WEB).port}`,
      url: URL_WEB,
      env: { API_URL: URL_API },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});

import { defineConfig, devices } from '@playwright/test';

const URL_WEB = process.env.E2E_URL_WEB ?? 'http://localhost:3000';
const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';

// Usa el Google Chrome instalado (channel «chrome»): no descarga navegadores.
// Levanta la web y la API ya compiladas (ejecuta `pnpm build` antes).
export default defineConfig({
  testDir: './pruebas',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: URL_WEB,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    {
      name: 'movil-360',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        viewport: { width: 360, height: 740 },
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @novit/api start',
      url: `${URL_API}/v1/salud`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        APP_ENTORNO: 'local',
        COLAS_DRIVER: 'local',
        ARCHIVOS_DRIVER: 'local',
        CORREO_DRIVER: 'local',
      },
    },
    {
      command: 'pnpm --filter @novit/web start',
      url: URL_WEB,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});

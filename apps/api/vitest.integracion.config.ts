import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Pruebas contra un PostgreSQL real (DATABASE_URL_PRUEBAS). No corren con `pnpm test`.
// Los datos se crean como dueño; la API bajo prueba conecta como novit_api (test/rol-api.global.ts).
export default defineConfig({
  test: {
    include: ['test/**/*.integracion.test.ts', 'src/**/*.integracion.test.ts'],
    root: './',
    // La API conecta como novit_api, el rol de producción (#142).
    globalSetup: ['test/rol-api.global.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});

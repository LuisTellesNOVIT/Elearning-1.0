import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Pruebas contra un PostgreSQL real (DATABASE_URL_PRUEBAS). No corren con `pnpm test`.
export default defineConfig({
  test: {
    include: ['test/**/*.integracion.test.ts', 'src/**/*.integracion.test.ts'],
    root: './',
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});

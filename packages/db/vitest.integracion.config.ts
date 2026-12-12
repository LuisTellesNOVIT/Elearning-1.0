import { defineConfig } from 'vitest/config';

// Pruebas contra un PostgreSQL real. No corren con `pnpm test`.
export default defineConfig({
  test: { include: ['src/**/*.integracion.test.ts'] },
});

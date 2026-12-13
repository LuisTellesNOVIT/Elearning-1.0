import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['src/pruebas/preparar.ts'],
    // axe-core y jsdom tardan más con la máquina cargada (turbo corre las tareas en paralelo).
    testTimeout: 20_000,
  },
});

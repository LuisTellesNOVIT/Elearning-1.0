import { defineConfig } from 'vitest/config';

// Pruebas de componentes de la web (#343): jsdom y Testing Library, como en @novit/ui.
export default defineConfig({
  test: {
    include: ['{app,components,lib,pruebas}/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['pruebas/preparar.ts'],
    testTimeout: 20_000,
  },
});

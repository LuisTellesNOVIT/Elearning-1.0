import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['casos/**/*.test.ts'] },
});

import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC compila los decoradores con sus metadatos (emitDecoratorMetadata), que NestJS
// necesita para la inyección de dependencias. esbuild/oxc no los emite.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    root: './',
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});

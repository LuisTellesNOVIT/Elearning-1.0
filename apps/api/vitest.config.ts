import swc from 'unplugin-swc';
import { configDefaults, defineConfig } from 'vitest/config';

// SWC compila los decoradores con sus metadatos (emitDecoratorMetadata), que NestJS
// necesita para la inyección de dependencias. esbuild/oxc no los emite.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    exclude: [...configDefaults.exclude, '**/*.integracion.test.ts'],
    root: './',
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});

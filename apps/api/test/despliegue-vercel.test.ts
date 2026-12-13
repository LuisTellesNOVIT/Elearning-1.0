import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREFIJO_API } from '../src/aplicacion.js';

const RAIZ = resolve(import.meta.dirname, '../../..');

interface Servicio {
  root: string;
  framework?: string;
  buildCommand?: string;
  outputDirectory?: string;
  bindings?: { type: string; service: string; format: string; env: string }[];
}
interface ConfigVercel {
  services: Record<string, Servicio>;
  rewrites: { source: string; destination: { service: string } }[];
  [clave: string]: unknown;
}

const vercel = JSON.parse(readFileSync(resolve(RAIZ, 'vercel.json'), 'utf8')) as ConfigVercel;

/**
 * Expresión con la que el builder de NestJS de Vercel (@vercel/nestjs) decide si un archivo es
 * el punto de entrada: tiene que importar @nestjs/core. Copiada de vercel/vercel,
 * packages/nestjs/src/build.ts (consultado el 12/12/2026).
 */
const IMPORTA_NEST_CORE = /(?:from|require|import)\s*(?:\(\s*)?["']@nestjs\/core["']\s*(?:\))?/;

describe('Despliegue en Vercel con Services (#55)', () => {
  it('main.ts importa @nestjs/core: Vercel lo reconoce como punto de entrada de NestJS', () => {
    const main = readFileSync(resolve(import.meta.dirname, '../src/main.ts'), 'utf8');
    expect(main).toMatch(IMPORTA_NEST_CORE);
  });

  it('la API es un servicio NestJS que migra y publica una salida autosuficiente', () => {
    const api = vercel.services.api;
    expect(api).toMatchObject({
      root: 'apps/api/',
      framework: 'nestjs',
      outputDirectory: 'salida-vercel',
    });
    expect(api?.buildCommand).toContain('--filter=@novit/api');
    expect(api?.buildCommand).toContain('migrate:despliegue');
    // Vercel publica el outputDirectory tal cual: empaquetar:vercel le agrega node_modules
    // y el package.json con "type": "module" (apps/api/scripts/empaquetar-vercel.mjs).
    expect(api?.buildCommand).toMatch(/empaquetar:vercel$/);
    expect(api?.buildCommand).not.toMatch(/seed|semilla/);
  });

  it('la web es Next.js y recibe la URL interna de la API como API_URL', () => {
    expect(vercel.services.web).toMatchObject({ root: 'apps/web/', framework: 'nextjs' });
    expect(vercel.services.web?.bindings).toEqual([
      { type: 'service', service: 'api', format: 'url', env: 'API_URL' },
    ]);
  });

  it(`las rutas /${PREFIJO_API} van a la API y el resto a la web, en ese orden`, () => {
    expect(vercel.rewrites).toEqual([
      { source: `/${PREFIJO_API}/(.*)`, destination: { service: 'api' } },
      { source: '/(.*)', destination: { service: 'web' } },
    ]);
  });

  it('no hay claves de build en el nivel superior (en modo services van en cada servicio)', () => {
    for (const clave of [
      'framework',
      'buildCommand',
      'installCommand',
      'outputDirectory',
      'functions',
      'devCommand',
      'ignoreCommand',
    ]) {
      expect(vercel).not.toHaveProperty(clave);
    }
  });
});

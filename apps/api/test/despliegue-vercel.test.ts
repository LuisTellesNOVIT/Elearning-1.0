import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREFIJO_API } from '../src/aplicacion.js';
import {
  CONSUMIDORES_VERCEL,
  PROGRAMACIONES_VERCEL,
  salidaConsumidor,
  servicioConsumidor,
} from '../src/infraestructura/colas/consumidores-vercel.js';

const RAIZ = resolve(import.meta.dirname, '../../..');

interface Servicio {
  root: string;
  framework?: string;
  buildCommand?: string;
  outputDirectory?: string;
  bindings?: { type: string; service: string; format: string; env: string }[];
  functions?: Record<string, { experimentalTriggers?: Record<string, unknown>[] }>;
}
interface ConfigVercel {
  services: Record<string, Servicio>;
  schedules?: Record<string, Record<string, unknown>>;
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

describe('Vercel Queues: cada tema tiene su consumidor (#141, RN-USR-05, RN-USR-07)', () => {
  const consumidores = Object.entries(vercel.services).filter(([nombre]) =>
    nombre.startsWith('cola-'),
  );

  it('hay un servicio consumidor por tema de CONSUMIDORES_VERCEL, y ninguno más', () => {
    expect(consumidores.map(([nombre]) => nombre).sort()).toEqual(
      CONSUMIDORES_VERCEL.map((c) => servicioConsumidor(c.tema)).sort(),
    );
  });

  it.each(CONSUMIDORES_VERCEL)(
    'el tema «$tema» se entrega a su servicio con un único disparador queue/v2beta',
    ({ tema, reintentarTrasSegundos, entregasMaximas }) => {
      const servicio = vercel.services[servicioConsumidor(tema)];
      expect(servicio).toMatchObject({
        root: 'apps/api/',
        framework: 'nestjs',
        outputDirectory: salidaConsumidor(tema),
      });
      // Vercel admite un solo disparador queue/v2beta por función, y el servicio tiene una sola
      // función: el index.js de su outputDirectory. El patrón la cubre sea cual sea la ruta con
      // que el builder la nombre (index.js o salida-colas/<tema>/index.js).
      expect(servicio?.functions).toEqual({
        '**/index.js': {
          experimentalTriggers: [
            {
              type: 'queue/v2beta',
              topic: tema,
              retryAfterSeconds: reintentarTrasSegundos,
              maxDeliveries: entregasMaximas,
            },
          ],
        },
      });
      // Arma las salidas (la de la API y las de los consumidores) solo si faltan, sin migrar.
      expect(servicio?.buildCommand).toMatch(/empaquetar:vercel --si-falta$/);
      expect(servicio?.buildCommand).toContain('--filter=@novit/api');
      expect(servicio?.buildCommand).not.toMatch(/migrate|seed|semilla/);
    },
  );

  it('los consumidores no tienen ruta pública: ninguna reescritura ni enlace apunta a ellos', () => {
    const nombres = new Set(consumidores.map(([nombre]) => nombre));
    expect(vercel.rewrites.some((r) => nombres.has(r.destination.service))).toBe(false);
    for (const servicio of Object.values(vercel.services)) {
      expect((servicio.bindings ?? []).some((b) => nombres.has(b.service))).toBe(false);
    }
  });

  it('la API no lleva disparadores: uno en su función la volvería privada', () => {
    expect(vercel.services.api?.functions).toBeUndefined();
  });

  it('RN-SEG-12 (decisión #102): la depuración de la auditoría se programa a las 03:00 de Lima', () => {
    expect(vercel.schedules).toEqual(
      Object.fromEntries(
        PROGRAMACIONES_VERCEL.map((p) => [
          p.nombre,
          { schedule: p.cron, timezone: p.zonaHoraria, topic: p.tema },
        ]),
      ),
    );
    expect(vercel.schedules?.['auditoria-depuracion']).toEqual({
      schedule: '0 3 * * *',
      timezone: 'America/Lima',
      topic: 'auditoria-depuracion',
    });
    for (const p of PROGRAMACIONES_VERCEL) {
      expect(CONSUMIDORES_VERCEL.map((c) => c.tema)).toContain(p.tema);
    }
  });
});

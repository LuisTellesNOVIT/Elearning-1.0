import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREFIJO_API } from '../src/aplicacion.js';
import {
  CONSUMIDORES_VERCEL,
  LIMITE_FUNCIONES_VERCEL,
  PROGRAMACIONES_VERCEL,
  SALIDA_CONSUMIDOR,
  SERVICIO_CONSUMIDOR,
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

describe('Vercel Queues: cada tema tiene su consumidor (#141, T-36 #266, RN-USR-05, RN-USR-07)', () => {
  const consumidores = Object.entries(vercel.services).filter(
    ([, servicio]) => servicio.functions !== undefined,
  );

  it('un solo servicio consume todos los temas; no quedan servicios «cola-<tema>»', () => {
    expect(consumidores.map(([nombre]) => nombre)).toEqual([SERVICIO_CONSUMIDOR]);
    expect(Object.keys(vercel.services).filter((n) => n.startsWith('cola-'))).toEqual([]);
    expect(Object.keys(vercel.services).sort()).toEqual(['api', SERVICIO_CONSUMIDOR, 'web'].sort());
  });

  it('la función del servicio «colas» tiene un disparador queue/v2beta por tema, con sus reintentos', () => {
    const servicio = vercel.services[SERVICIO_CONSUMIDOR];
    expect(servicio).toMatchObject({
      root: 'apps/api/',
      framework: 'nestjs',
      outputDirectory: SALIDA_CONSUMIDOR,
    });
    // Una sola función: el index.js de su outputDirectory. El patrón la cubre sea cual sea la ruta
    // con que el builder la nombre (index.js o salida-colas/index.js). El tema de cada mensaje le
    // llega en metadata.topicName.
    expect(Object.keys(servicio?.functions ?? {})).toEqual(['**/index.js']);
    expect(servicio?.functions?.['**/index.js']?.experimentalTriggers).toEqual(
      CONSUMIDORES_VERCEL.map(({ tema, reintentarTrasSegundos, entregasMaximas }) => ({
        type: 'queue/v2beta',
        topic: tema,
        retryAfterSeconds: reintentarTrasSegundos,
        maxDeliveries: entregasMaximas,
      })),
    );
    // Arma las salidas (la de la API y la del consumidor) solo si faltan, sin migrar.
    expect(servicio?.buildCommand).toMatch(/empaquetar:vercel --si-falta$/);
    expect(servicio?.buildCommand).toContain('--filter=@novit/api');
    expect(servicio?.buildCommand).not.toMatch(/migrate|seed|semilla/);
  });

  it('cada tema tiene un solo disparador: no se repite ni usa comodines', () => {
    const temas = (
      vercel.services[SERVICIO_CONSUMIDOR]?.functions?.['**/index.js']?.experimentalTriggers ?? []
    ).map((d) => String(d.topic));
    expect(new Set(temas).size).toBe(temas.length);
    expect(temas.some((t) => t.includes('*'))).toBe(false);
  });

  it('los consumidores no tienen ruta pública: ninguna reescritura ni enlace apunta a ellos', () => {
    const nombres = new Set(consumidores.map(([nombre]) => nombre));
    expect(vercel.rewrites.some((r) => nombres.has(r.destination.service))).toBe(false);
    for (const servicio of Object.values(vercel.services)) {
      expect((servicio.bindings ?? []).some((b) => nombres.has(b.service))).toBe(false);
    }
  });

  it('la API no lleva disparadores: uno en su función la volvería privada', () => {
    expect(vercel.services.api?.functions).toBeUndefined();
    expect(vercel.services.web?.functions).toBeUndefined();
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

describe('T-36 (#266): funciones por despliegue en el plan Hobby de Vercel', () => {
  const script = resolve(RAIZ, 'scripts/verificar-funciones-vercel.mjs');
  const verificar = (archivo?: string) =>
    spawnSync(process.execPath, archivo ? [script, archivo] : [script], { encoding: 'utf8' });

  it('vercel.json declara 12 funciones o menos (web, api y colas)', () => {
    const r = verificar();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain(`3 de ${LIMITE_FUNCIONES_VERCEL} funciones como máximo`);
  });

  it('el script usa el mismo límite que consumidores-vercel.ts', () => {
    expect(readFileSync(script, 'utf8')).toContain(
      `export const LIMITE_FUNCIONES_VERCEL = ${LIMITE_FUNCIONES_VERCEL};`,
    );
  });

  it('falla con 13 funciones, como la configuración de #241', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'funciones-vercel-'));
    const archivo = join(carpeta, 'vercel.json');
    const servicios = Object.fromEntries(
      Array.from({ length: 13 }, (_, i) => [`servicio-${i}`, { root: 'apps/api/' }]),
    );
    writeFileSync(archivo, JSON.stringify({ services: servicios }));
    const r = verificar(archivo);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('declara 13 funciones');
    expect(r.stderr).toContain(`admite ${LIMITE_FUNCIONES_VERCEL} por despliegue`);
  });

  it('varios disparadores en una función no suman funciones; varios patrones sí', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'funciones-vercel-'));
    const archivo = join(carpeta, 'vercel.json');
    const disparadores = Array.from({ length: 30 }, (_, i) => ({
      type: 'queue/v2beta',
      topic: `tema-${i}`,
    }));
    const servicios: Record<string, Servicio> = {
      colas: {
        root: 'apps/api/',
        functions: { '**/index.js': { experimentalTriggers: disparadores } },
      },
    };
    for (let i = 0; i < 10; i++) servicios[`s${i}`] = { root: 'apps/api/' };
    servicios.varias = { root: 'apps/api/', functions: { 'a.js': {}, 'b.js': {} } };
    writeFileSync(archivo, JSON.stringify({ services: servicios }));
    const r = verificar(archivo);
    expect(r.status, r.stderr).toBe(1); // 1 + 10 + 2 = 13
    servicios.varias = { root: 'apps/api/' };
    writeFileSync(archivo, JSON.stringify({ services: servicios }));
    expect(verificar(archivo).status).toBe(0); // 1 + 10 + 1 = 12
  });
});

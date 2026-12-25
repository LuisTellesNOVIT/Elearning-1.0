import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREFIJO_API } from '../src/aplicacion.js';
import {
  CONSUMIDORES_VERCEL,
  LIMITE_DISPARADORES_COLA_POR_FUNCION,
  LIMITE_FUNCIONES_VERCEL,
  PERFILES,
  PERFILES_COLAS,
  PROGRAMACIONES_VERCEL,
  patronDelPerfil,
  salidaConsumidor,
  servicioConsumidor,
  temaFisico,
  temasDelPerfil,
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

  it('hay un servicio de colas por perfil, y ninguno más (web, api y 3 de colas)', () => {
    expect(consumidores.map(([nombre]) => nombre).sort()).toEqual(
      PERFILES.map(servicioConsumidor).sort(),
    );
    expect(Object.keys(vercel.services).sort()).toEqual(
      ['api', 'web', 'cola-r60', 'cola-r120', 'cola-r300'].sort(),
    );
  });

  it.each(PERFILES)(
    'la función de «cola-%s» tiene un solo disparador queue/v2beta, comodín, con su perfil',
    (perfil) => {
      const servicio = vercel.services[servicioConsumidor(perfil)];
      expect(servicio).toMatchObject({
        root: 'apps/api/',
        framework: 'nestjs',
        outputDirectory: salidaConsumidor(perfil),
      });
      // Una sola función: el index.js de su outputDirectory. Vercel admite un solo disparador
      // queue/v2beta por función; el comodín cubre todos los temas del perfil.
      expect(servicio?.functions).toEqual({
        '**/index.js': {
          experimentalTriggers: [
            {
              type: 'queue/v2beta',
              topic: patronDelPerfil(perfil),
              retryAfterSeconds: PERFILES_COLAS[perfil].reintentarTrasSegundos,
              maxDeliveries: PERFILES_COLAS[perfil].entregasMaximas,
            },
          ],
        },
      });
      expect(temasDelPerfil(perfil).length).toBeGreaterThan(0);
      // Arma las salidas (la de la API y las de los consumidores) solo si faltan, sin migrar.
      expect(servicio?.buildCommand).toMatch(/empaquetar:vercel --si-falta$/);
      expect(servicio?.buildCommand).toContain('--filter=@novit/api');
      expect(servicio?.buildCommand).not.toMatch(/migrate|seed|semilla/);
    },
  );

  it('T-36 (#266): los perfiles acordados (60 s y 5, 120 s y 3, 300 s y 5) y sus temas', () => {
    expect(PERFILES_COLAS).toEqual({
      r60: { reintentarTrasSegundos: 60, entregasMaximas: 5 },
      r120: { reintentarTrasSegundos: 120, entregasMaximas: 3 },
      r300: { reintentarTrasSegundos: 300, entregasMaximas: 5 },
    });
    const temas = (perfil: (typeof PERFILES)[number]) => temasDelPerfil(perfil).map((c) => c.tema);
    expect(temas('r60')).toEqual([
      'notificaciones-envio',
      'banco-importacion',
      'calificaciones-exportacion',
      'rutas-matricula',
      // T-135 (#562): avisos por hecho.
      'avisos-hecho',
      'leads-cotizacion',
    ]);
    expect(temas('r120')).toEqual([
      'usuarios-importacion',
      'cursos-scorm',
      'evaluacion-cierre',
      'certificados-pdf',
      'reportes-avance',
      // HU-A11 (#82): una cola nueva es una línea en CONSUMIDORES_VERCEL, sin tocar vercel.json.
      'encuestas',
      'emifast-lotes',
    ]);
    expect(temas('r300')).toEqual([
      'auditoria-depuracion',
      'cursos-transcodificacion',
      'certificados-vencimientos',
      // HU-A08 (#81): evaluación diaria y eventos de las automatizaciones.
      'automatizaciones',
      'emifast-sincronizacion',
      // T-39 (#288): el retorno de las 23:59 tiene tema propio.
      'emifast-retorno',
      // HU-A14 (#78): job de las 02:00 y seguimiento de los lunes de la activación.
      'activacion-diaria',
      'activacion-seguimiento',
      // HU-S05 (#79): revisión diaria de «sin arranque» (RN-ACT-15).
      'activacion-sin-arranque',
      // T-33 (#262): racha de los lunes (RN-LOG-04) y job diario de logros (P-159 #323).
      'logros-racha',
      'logros-diaria',
      // T-135 (#562): avisos programados (RN-NOT-12); los encola evaluacion-cierre.
      'avisos-programados',
      // T-160 (#601): repasos del día (RN-RPS-03); los encola evaluacion-cierre.
      'repasos',
    ]);
  });

  it('cada tema cae en el comodín de su perfil y en ningún otro', () => {
    for (const { tema, perfil } of CONSUMIDORES_VERCEL) {
      const fisico = temaFisico(tema);
      const calzan = PERFILES.filter((p) => fisico.startsWith(patronDelPerfil(p).slice(0, -1)));
      expect(calzan, fisico).toEqual([perfil]);
    }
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
          { schedule: p.cron, timezone: p.zonaHoraria, topic: temaFisico(p.tema) },
        ]),
      ),
    );
    expect(vercel.schedules?.['auditoria-depuracion']).toEqual({
      schedule: '0 3 * * *',
      timezone: 'America/Lima',
      topic: 'r300-auditoria-depuracion',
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

  it('vercel.json declara 12 funciones o menos (web, api y 3 de colas)', () => {
    const r = verificar();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain(`5 de ${LIMITE_FUNCIONES_VERCEL} funciones como máximo`);
  });

  it('el script usa los mismos límites que consumidores-vercel.ts', () => {
    const texto = readFileSync(script, 'utf8');
    expect(texto).toContain(`export const LIMITE_FUNCIONES_VERCEL = ${LIMITE_FUNCIONES_VERCEL};`);
    expect(texto).toContain(
      `export const LIMITE_DISPARADORES_COLA_POR_FUNCION = ${LIMITE_DISPARADORES_COLA_POR_FUNCION};`,
    );
  });

  it('falla con dos disparadores queue/v2beta en una función, como la vista previa de #270', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'funciones-vercel-'));
    const archivo = join(carpeta, 'vercel.json');
    const disparadores = ['banco-importacion', 'cursos-scorm'].map((topic) => ({
      type: 'queue/v2beta',
      topic,
    }));
    writeFileSync(
      archivo,
      JSON.stringify({
        services: {
          colas: {
            root: 'apps/api/',
            functions: { '**/index.js': { experimentalTriggers: disparadores } },
          },
        },
      }),
    );
    const r = verificar(archivo);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('tiene 2 disparadores queue/v2beta');
    expect(r.stderr).toContain(`admite ${LIMITE_DISPARADORES_COLA_POR_FUNCION} por función`);
  });

  it('falla con 11 disparadores en una función (límite del esquema)', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'funciones-vercel-'));
    const archivo = join(carpeta, 'vercel.json');
    const disparadores = Array.from({ length: 11 }, () => ({ type: 'schedule/v1beta' }));
    writeFileSync(
      archivo,
      JSON.stringify({
        services: {
          tareas: {
            root: 'apps/api/',
            functions: { '**/index.js': { experimentalTriggers: disparadores } },
          },
        },
      }),
    );
    const r = verificar(archivo);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('tiene 11 disparadores; Vercel admite 10 por función');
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

  it('un disparador comodín no suma funciones; varios patrones sí', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'funciones-vercel-'));
    const archivo = join(carpeta, 'vercel.json');
    const servicios: Record<string, Servicio> = {
      colas: {
        root: 'apps/api/',
        functions: {
          '**/index.js': { experimentalTriggers: [{ type: 'queue/v2beta', topic: 'r60-*' }] },
        },
      },
    };
    for (let i = 0; i < 10; i++) servicios[`s${i}`] = { root: 'apps/api/' };
    servicios.varias = { root: 'apps/api/', functions: { 'a.js': {}, 'b.js': {} } };
    writeFileSync(archivo, JSON.stringify({ services: servicios }));
    const r = verificar(archivo);
    expect(r.status, r.stderr).toBe(1); // 1 + 10 + 2 = 13
    expect(r.stderr).toContain('declara 13 funciones');
    servicios.varias = { root: 'apps/api/' };
    writeFileSync(archivo, JSON.stringify({ services: servicios }));
    expect(verificar(archivo).status).toBe(0); // 1 + 10 + 1 = 12
  });
});

describe('T-65 (#384): tamaño de las funciones de Vercel', () => {
  const script = resolve(RAIZ, 'scripts/verificar-tamano-funciones-vercel.mjs');
  const LIMITE_FUNCION_MB = Number(
    /export const LIMITE_FUNCION_MB = (\d+);/.exec(readFileSync(script, 'utf8'))?.[1],
  );
  const verificar = (archivo: string) =>
    spawnSync(process.execPath, [script, archivo], { encoding: 'utf8' });

  /** Un vercel.json con un servicio cuya salida tiene los archivos indicados (ruta → bytes). */
  function proyecto(archivos: Record<string, number>, conSalida = true): string {
    const carpeta = mkdtempSync(join(tmpdir(), 'tamano-funciones-'));
    const salida = join(carpeta, 'apps/api/salida-vercel');
    if (conSalida) {
      for (const [ruta, bytes] of Object.entries(archivos)) {
        mkdirSync(dirname(join(salida, ruta)), { recursive: true });
        writeFileSync(join(salida, ruta), Buffer.alloc(bytes));
      }
    }
    const archivo = join(carpeta, 'vercel.json');
    writeFileSync(
      archivo,
      JSON.stringify({
        services: {
          web: { root: 'apps/web/', framework: 'nextjs' },
          api: { root: 'apps/api/', framework: 'nestjs', outputDirectory: 'salida-vercel' },
        },
      }),
    );
    return archivo;
  }

  it('mide cada servicio con outputDirectory y pasa bajo el límite', () => {
    const r = verificar(proyecto({ 'main.js': 1_000_000, 'node_modules/a/index.js': 500_000 }));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('servicio «api» (apps/api/salida-vercel): 1.5 MB en 2 archivos');
    expect(r.stdout).not.toContain('«web»');
    expect(r.stdout).toContain(`${LIMITE_FUNCION_MB} MB como máximo`);
  });

  it(`falla si una función supera ${LIMITE_FUNCION_MB} MB`, () => {
    const r = verificar(proyecto({ 'main.js': LIMITE_FUNCION_MB * 1_000_000 + 1 }));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`el límite acordado es ${LIMITE_FUNCION_MB} MB por función`);
  });

  it('falla si la salida trae mapas de fuentes', () => {
    const r = verificar(proyecto({ 'main.js': 10, 'node_modules/x/x.js.map': 10 }));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('trae 1 mapas de fuentes (node_modules/x/x.js.map');
  });

  it('falla si la salida no está armada', () => {
    const r = verificar(proyecto({}, false));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no existe apps/api/salida-vercel');
  });

  it('empaquetar-vercel copia de Swagger UI todo lo que enlaza la página de @nestjs/swagger', () => {
    // El paquete no exporta la subruta: se llega desde su punto de entrada (dist/index.js).
    const distSwagger = dirname(createRequire(import.meta.url).resolve('@nestjs/swagger'));
    const plantilla = readFileSync(join(distSwagger, 'swagger-ui/constants.js'), 'utf8');
    // swagger-ui-init.js lo genera @nestjs/swagger; no está en swagger-ui-dist.
    const enlazados = [...plantilla.matchAll(/<% baseUrl %>([\w.-]+)/g)]
      .map(([, archivo]) => archivo)
      .filter((archivo) => archivo !== 'swagger-ui-init.js');
    expect(enlazados).toEqual(
      expect.arrayContaining(['swagger-ui.css', 'swagger-ui-bundle.js', 'favicon-32x32.png']),
    );
    const empaquetar = readFileSync(
      resolve(import.meta.dirname, '../scripts/empaquetar-vercel.mjs'),
      'utf8',
    );
    const lista = /const ARCHIVOS_SWAGGER_UI = \[([^\]]+)\]/.exec(empaquetar)?.[1] ?? '';
    for (const archivo of [...enlazados, 'absolute-path.js', 'package.json']) {
      expect(lista).toContain(`'${archivo}'`);
    }
    expect(lista).not.toMatch(/\.map'|es-bundle/);
  });
});

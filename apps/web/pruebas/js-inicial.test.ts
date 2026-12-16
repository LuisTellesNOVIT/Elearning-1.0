// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = resolve(import.meta.dirname, '../../..');
const SCRIPT = resolve(RAIZ, 'scripts/verificar-js-inicial.mjs');
const LIMITE_KB = Number(/export const LIMITE_KB = (\d+);/.exec(readFileSync(SCRIPT, 'utf8'))?.[1]);
const RUTAS = [...readFileSync(SCRIPT, 'utf8').matchAll(/ruta: '([^']+)'/g)].map((m) => m[1] ?? '');

const verificar = (carpeta: string) =>
  spawnSync(process.execPath, [SCRIPT, carpeta], { encoding: 'utf8' });

/** Un .next falso: archivos principales comunes y un trozo propio por página (ruta → bytes). */
function build(bytesPorRuta: (ruta: string) => number, sinRuta?: string): string {
  const carpeta = mkdtempSync(join(tmpdir(), 'js-inicial-'));
  const escribir = (relativa: string, contenido: string | Buffer) => {
    mkdirSync(dirname(join(carpeta, relativa)), { recursive: true });
    writeFileSync(join(carpeta, relativa), contenido);
  };
  escribir(
    'build-manifest.json',
    JSON.stringify({ rootMainFiles: ['static/chunks/principal.js'] }),
  );
  escribir('static/chunks/principal.js', 'console.log("principal");'.repeat(1000));
  RUTAS.forEach((ruta, i) => {
    if (ruta === sinRuta) return;
    // Bytes aleatorios: no se comprimen, así el peso gzip es casi el tamaño real.
    escribir(`static/chunks/pagina-${i}.js`, randomBytes(bytesPorRuta(ruta)));
    const manifiesto = {
      entryJSFiles: {
        '[project]/apps/web/app/layout': ['static/chunks/principal.js'],
        [`[project]/apps/web/app/${ruta}/page`]: [
          `static/chunks/pagina-${i}.js`,
          'static/chunks/estilos.css',
        ],
      },
    };
    escribir(
      `server/app/${ruta}/page_client-reference-manifest.js`,
      `globalThis.__RSC_MANIFEST = globalThis.__RSC_MANIFEST || {};\n` +
        `globalThis.__RSC_MANIFEST[${JSON.stringify('/' + ruta + '/page')}] = ` +
        `${JSON.stringify(manifiesto)};`,
    );
  });
  return carpeta;
}

describe('T-66 (#385): JavaScript inicial de las pantallas del trabajador (§11)', () => {
  it('mide Inicio, Mis cursos, reproductor, evaluación, certificados y activación', () => {
    expect(LIMITE_KB).toBe(250);
    for (const ruta of [
      '(portales)/inicio',
      '(portales)/mis-cursos',
      '(portales)/cursos/[id]/lecciones/[leccionId]',
      '(portales)/cursos/[id]/evaluacion',
      '(portales)/certificados',
      'a/[codigo]',
    ]) {
      expect(RUTAS).toContain(ruta);
    }
  });

  it('pasa cuando cada pantalla pesa menos de 250 KB comprimido', () => {
    const r = verificar(build(() => 100_000));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('Inicio');
    expect(r.stdout).toContain('250 KB o menos');
  });

  it('falla si una pantalla pasa de 250 KB comprimido y la nombra', () => {
    const r = verificar(build((ruta) => (ruta === '(portales)/mis-cursos' ? 260_000 : 100_000)));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('«Mis cursos»');
    expect(r.stderr).toContain('el límite de §11 es 250 KB');
    expect(r.stderr).not.toContain('«Inicio»');
  });

  it('falla si una pantalla del trabajador ya no existe en el build', () => {
    const r = verificar(build(() => 1000, '(portales)/certificados'));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('«Certificados»: no existe');
  });

  it('falla si no hay build', () => {
    const r = verificar(mkdtempSync(join(tmpdir(), 'js-inicial-vacio-')));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Corre antes `pnpm --filter @novit/web build`');
  });
});

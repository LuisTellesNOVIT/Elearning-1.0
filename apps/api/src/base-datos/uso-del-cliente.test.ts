import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// #142 (calidad M1): segunda barrera, además de la regla de lint de eslint.config.mjs. Recorre el
// código de la API y falla si algo fuera de base-datos consulta la base sin la RLS del alcance.

const raiz = resolve(import.meta.dirname, '..');

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return e.name === 'base-datos' ? [] : archivos(ruta);
    return e.name.endsWith('.ts') && !e.name.endsWith('.test.ts') ? [ruta] : [];
  });
}

const PROHIBIDOS: { patron: RegExp; motivo: string }[] = [
  { patron: /\$(queryRawUnsafe|executeRawUnsafe)\b/, motivo: 'SQL armado con texto' },
  { patron: /(?<!\bthis)\.cliente\b|\[\s*['"`]cliente['"`]\s*\]/, motivo: 'cliente de BaseDatos' },
  { patron: /\bcrearClientePrisma\b/, motivo: 'otro cliente de Prisma' },
];

describe('Nadie fuera de base-datos consulta sin la RLS del alcance (#142)', () => {
  it('ningún archivo de la API usa $queryRawUnsafe, .cliente ni crearClientePrisma', () => {
    const hallazgos: string[] = [];
    for (const archivo of archivos(raiz)) {
      readFileSync(archivo, 'utf8')
        .split('\n')
        .forEach((linea, i) => {
          for (const { patron, motivo } of PROHIBIDOS) {
            if (patron.test(linea)) {
              hallazgos.push(`${relative(raiz, archivo)}:${i + 1} (${motivo})`);
            }
          }
        });
    }
    expect(hallazgos).toEqual([]);
  });

  it('la búsqueda detecta los usos prohibidos', () => {
    const detecta = (linea: string) => PROHIBIDOS.some(({ patron }) => patron.test(linea));
    expect(detecta('await tx.$queryRawUnsafe(sql);')).toBe(true);
    expect(detecta('this.baseDatos.cliente.usuario.findMany()')).toBe(true);
    expect(detecta("base['cliente']")).toBe(true);
    expect(detecta('crearClientePrisma(url)')).toBe(true);
    // El campo propio de otra clase (p. ej. el cliente de Vercel Queues) sí se permite.
    expect(detecta('await this.cliente.send(tema, carga);')).toBe(false);
    expect(detecta('await tx.$queryRaw`SELECT 1`;')).toBe(false);
  });
});

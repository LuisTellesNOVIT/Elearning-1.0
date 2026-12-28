import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Vitest corre con la carpeta de la web como raíz. */
const WEB = process.cwd();
/** Azules propios de FeSeguros: en otra marca solo pueden quedar como valor de reserva de una variable. */
const AZULES = /#(?:287da1|1f6584|1b3a4b|0b2a3a|04141c|04161f)\b/i;

function hojas(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return hojas(ruta);
    return e.name.endsWith('.css') ? [ruta] : [];
  });
}

describe('Color por marca (T-176, T-177, RN-ORG-07)', () => {
  it('ninguna hoja de estilos deja fijo un azul de FeSeguros', () => {
    const archivos = ['app', 'components'].flatMap((c) => hojas(join(WEB, c)));
    expect(archivos.length).toBeGreaterThan(10);
    const fijos = archivos.flatMap((ruta) =>
      readFileSync(ruta, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
        .split('\n')
        .flatMap((linea, i) =>
          AZULES.test(linea.replace(/^\s*--[\w-]+:.*$/, '').replace(/var\(--[\w-]+,[^)]*\)/g, ''))
            ? [`${relative(WEB, ruta)}:${i + 1}`]
            : [],
        ),
    );
    expect(fijos).toEqual([]);
  });
});

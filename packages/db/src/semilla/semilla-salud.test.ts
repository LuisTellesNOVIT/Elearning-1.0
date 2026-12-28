import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIAS_SALUD, CURSOS } from './datos-etapa-1.js';
import { CURSOS_CATALOGO } from './datos-catalogo.js';
import { CURSOS_NUEVOS } from './datos-nuevos.js';
import { CURSOS_ANUNCIADOS, CURSOS_SALUD, PARTES_SALUD } from './datos-salud.js';
import { RUTAS_SALUD } from './rutas-salud.js';
import { VIDEOS_AFILIADOS } from './videos-afiliados.js';

// T-174 (#627): 20 cursos de salud para afiliados y sus familias: 6 completos y 14 «Próximamente».

const raiz = resolve(import.meta.dirname, '../../../..');
const publico = (ruta: string) => resolve(raiz, 'apps/web/public', `.${ruta}`);
const creditos = readFileSync(publico('/muestra/cursos/CREDITOS.md'), 'utf8');
const VEINTE = [...CURSOS_SALUD, ...CURSOS_ANUNCIADOS];

describe('Cursos de salud (T-174 #627)', () => {
  it('son 6 completos y 14 anunciados; códigos (RN-CUR-08), títulos (RN-CUR-01) e ids no chocan', () => {
    expect(CURSOS_SALUD.map((c) => c.codigo)).toEqual(
      'PRESIO INFART ANEMIA DIABET CHEQ ANIMO'.split(' '),
    );
    expect(CURSOS_ANUNCIADOS).toHaveLength(14);
    const todos = [...CURSOS, ...CURSOS_CATALOGO, ...CURSOS_NUEVOS, ...VEINTE];
    expect(new Set(todos.map((c) => c.codigo)).size).toBe(todos.length);
    expect(new Set(todos.map((c) => c.titulo.toLowerCase())).size).toBe(todos.length);
    expect(new Set(VEINTE.map((c) => c.id)).size).toBe(20);
  });

  it.each(VEINTE.map((c) => [c.codigo, c] as const))(
    '%s: ficha (RN-CUR-02, RN-CUR-11) con «Contenido de demostración» y su portada',
    (codigo, c) => {
      expect(codigo).toMatch(/^[A-Z0-9]{2,6}$/);
      // La categoría es la ruta en la que va, o en la que irá al publicarse.
      const ruta = RUTAS_SALUD.find((r) => r.nombre === c.categoria);
      expect([...(ruta?.cursos ?? []), ...(ruta?.proximos ?? [])]).toContain(codigo);
      expect(c.descripcion).toMatch(/^\[MUESTRA\] .{30,}/);
      expect(c.descripcion).toContain('Contenido de demostración');
      expect(c.aprendizajes?.length).toBeGreaterThanOrEqual(3);
      for (const h of c.habilidades ?? []) expect(h.length).toBeLessThanOrEqual(40);
      const portada = readFileSync(publico(c.portada));
      expect([...portada.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
      expect(portada.length).toBeLessThan(150_000);
      expect(creditos).toContain(`\`${c.portada.split('/').pop() ?? ''}\``);
    },
  );

  it('hay una categoría por ruta y los enunciados van sin «[MUESTRA]» (decisión #24)', () => {
    expect(CATEGORIAS_SALUD).toEqual(RUTAS_SALUD.map((r) => r.nombre));
    for (const c of CURSOS_SALUD) {
      expect(c.preguntas).toHaveLength(60);
      for (const p of c.preguntas) expect(p.enunciado).toMatch(/^(?!.*MUESTRA).{10,}$/);
    }
  });

  it.each(PARTES_SALUD.map((c) => [c.codigo, c] as const))(
    '%s: 2 partes con video, lectura y caso; toda lectura remite al médico y al 106',
    (_codigo, { partes }) => {
      expect(partes).toHaveLength(2);
      for (const { titulo, lecciones } of partes) {
        expect(titulo).toMatch(/^\[MUESTRA\] Parte [12] · /);
        const [video, lectura, caso] = lecciones;
        expect(video?.video?.leccion).toBe(video?.titulo);
        expect(lectura?.contenido_texto).toContain('Este curso no reemplaza a tu médico');
        expect(lectura?.contenido_texto).toContain('106 (SAMU)');
        expect(caso?.contenido_texto?.match(/<h3>/g)).toHaveLength(3);
        expect(caso?.contenido_texto?.match(/<li><strong>/g)).toHaveLength(3);
        for (const l of lecciones) {
          expect(l.titulo.length).toBeLessThanOrEqual(120);
          expect(l.contenido_texto ?? '').not.toMatch(/undefined/);
        }
      }
    },
  );

  it('ánimo: quien lee sobre suicidio encuentra la Línea 113, opción 5, en las dos lecturas', () => {
    const animo = PARTES_SALUD.find((c) => c.codigo === 'ANIMO');
    for (const { lecciones } of animo?.partes ?? []) {
      expect(lecciones[1]?.contenido_texto).toContain('Línea 113, opción 5');
    }
  });

  it('no nombra a ninguna aseguradora ni habla del trabajo como los cursos de SST', () => {
    const texto = JSON.stringify([VEINTE, PARTES_SALUD, RUTAS_SALUD, VIDEOS_AFILIADOS], (_k, v) =>
      typeof v === 'bigint' ? Number(v) : (v as unknown),
    );
    expect(texto).not.toMatch(/sanna|feseguros|obrero|supervisor|prevencionista/i);
  });

  it('las rutas llevan solo cursos completos (RN-RUT-01) y reservan los anunciados', () => {
    expect(RUTAS_SALUD).toHaveLength(5);
    const completos = CURSOS_SALUD.map((c) => c.codigo);
    for (const r of RUTAS_SALUD) {
      expect(r.cursos.length).toBeGreaterThan(0);
      for (const c of r.cursos) expect(completos).toContain(c);
    }
    expect(RUTAS_SALUD.flatMap((r) => r.proximos).sort()).toEqual(
      CURSOS_ANUNCIADOS.map((c) => c.codigo).sort(),
    );
  });

  it.each(Object.values(VIDEOS_AFILIADOS).map((v) => [v.s3_key, v] as const))(
    '%s: archivo, portada, subtítulos y tres preguntas',
    (_clave, v) => {
      const base = v.s3_key.replace('muestra/', '/videos-muestra/').replace('.mp4', '');
      expect(BigInt(readFileSync(publico(`${base}.mp4`)).length)).toBe(v.bytes);
      expect(existsSync(publico(`${base}.jpg`))).toBe(true);
      const vtt = readFileSync(
        resolve(raiz, 'packages/db/muestras', v.vtt_key.replace('muestra/', '')),
        'utf8',
      );
      expect(vtt).toMatch(/^WEBVTT/);
      const preguntas = JSON.parse(readFileSync(publico(`${base}.preguntas.json`), 'utf8')) as {
        momento: number;
        opciones: string[];
        correcta: number;
      }[];
      expect(preguntas).toHaveLength(3);
      for (const p of preguntas) {
        expect(p.opciones).toHaveLength(3);
        expect(p.momento).toBeLessThan(v.duracion_seg);
        expect([0, 1, 2]).toContain(p.correcta);
      }
    },
  );
});

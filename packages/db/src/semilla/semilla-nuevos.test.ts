import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIAS, CURSOS } from './datos-etapa-1.js';
import { CURSOS_CATALOGO, RUTAS_CATALOGO } from './datos-catalogo.js';
import { CURSOS_NUEVOS, PARTES_NUEVAS } from './datos-nuevos.js';
import { VIDEOS_CAMPO } from './videos-campo.js';
import { VIDEOS_GESTION } from './videos-gestion.js';
import { VIDEOS_NUEVOS } from './videos-nuevos.js';

// T-156 (#593): los doce cursos nuevos (también los de T-164, #609, y T-166, #613) cumplen el mismo estándar que los 18 del catálogo.

const raiz = resolve(import.meta.dirname, '../../../..');
const publico = (ruta: string) => resolve(raiz, 'apps/web/public', `.${ruta}`);
const creditos = readFileSync(publico('/muestra/cursos/CREDITOS.md'), 'utf8');
const TODOS = [...CURSOS, ...CURSOS_CATALOGO, ...CURSOS_NUEVOS];

describe('Cursos nuevos (T-156 #593)', () => {
  it('códigos (RN-CUR-08), títulos (RN-CUR-01) e ids no chocan con los del catálogo', () => {
    expect(CURSOS_NUEVOS.map((c) => c.codigo)).toEqual(
      'MANOS ORDEN SOL INCID IPERC ESTRES HOSTIG COMITE LIDER IZAJE EXCAV MONTAC'.split(' '),
    );
    expect(new Set(TODOS.map((c) => c.codigo)).size).toBe(30);
    expect(new Set(TODOS.map((c) => c.titulo.toLowerCase())).size).toBe(30);
    const ids = [...CURSOS_CATALOGO, ...RUTAS_CATALOGO, ...CURSOS_NUEVOS].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(CURSOS_NUEVOS.map((c) => [c.codigo, c] as const))(
    '%s: ficha completa (RN-CUR-02, RN-CUR-11), «[MUESTRA]» y con su foto',
    (codigo, c) => {
      expect(codigo).toMatch(/^[A-Z0-9]{2,6}$/);
      expect(CATEGORIAS.map((x) => x.nombre as string)).toContain(c.categoria);
      expect(c.descripcion).toMatch(/^\[MUESTRA\] .{30,}/);
      expect(c.aprendizajes?.length).toBeGreaterThanOrEqual(3);
      for (const h of c.habilidades ?? []) expect(h.length).toBeLessThanOrEqual(40);
      const foto = readFileSync(publico(c.portada));
      expect([...foto.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
      expect(foto.length).toBeLessThan(150_000);
      expect(creditos).toContain(`\`${c.portada.split('/').pop() ?? ''}\``);
    },
  );

  it.each(PARTES_NUEVAS.map((c) => [c.codigo, c] as const))(
    '%s: 2 partes con video, lectura y caso práctico de tres decisiones',
    (_codigo, { partes }) => {
      expect(partes).toHaveLength(2);
      for (const { titulo, lecciones } of partes) {
        expect(titulo).toMatch(/^\[MUESTRA\] Parte [12] · /);
        const [video, lectura, caso] = lecciones;
        expect(video?.titulo).toMatch(/^\[MUESTRA\] Video: /);
        expect(video?.video?.leccion).toBe(video?.titulo);
        expect(lectura?.titulo).toMatch(/^\[MUESTRA\] Lectura: /);
        expect(caso?.titulo).toMatch(/^\[MUESTRA\] Caso práctico: /);
        expect(caso?.contenido_texto?.match(/<h3>/g)).toHaveLength(3);
        expect(caso?.contenido_texto?.match(/<li><strong>/g)).toHaveLength(3);
        for (const l of lecciones) {
          expect(l.titulo.length).toBeLessThanOrEqual(120);
          expect(l.contenido_texto ?? '').not.toMatch(/undefined|obrero/i);
        }
      }
    },
  );

  it.each(
    Object.values({ ...VIDEOS_NUEVOS, ...VIDEOS_GESTION, ...VIDEOS_CAMPO }).map(
      (v) => [v.s3_key, v] as const,
    ),
  )('%s: archivo, portada, subtítulos y tres preguntas', (_clave, v) => {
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
  });
});

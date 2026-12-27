import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CURSOS_EN_PARTES } from './datos-partes.js';
import { CURSOS_REHECHOS } from './datos-rehacer.js';
import { PARTES_NUEVAS } from './datos-nuevos.js';
import { PARTES_SALUD } from './datos-salud.js';
import { VIDEOS } from './datos-videos.js';

// T-158 (#597): estándar de todos los cursos, también los que vengan. El largo de la opción no debe
// delatar la respuesta: con tres opciones, el azar da 33 %.

const videosWeb = resolve(import.meta.dirname, '../../../../apps/web/public/videos-muestra');
const CURSOS = [...CURSOS_EN_PARTES, ...CURSOS_REHECHOS, ...PARTES_NUEVAS, ...PARTES_SALUD];
const lecciones = CURSOS.flatMap((c) =>
  c.partes.flatMap((p) => p.lecciones.map((l) => ({ codigo: c.codigo, ...l }))),
);

const esLaMasLarga = (opciones: string[], correcta: number) =>
  opciones.every((o, i) => i === correcta || o.length < (opciones[correcta] ?? '').length);

describe('Preguntas sin pistas y videos propios (T-158 #597)', () => {
  it('casos prácticos: la correcta no suele ser la más larga', () => {
    const casos = lecciones.filter((l) => l.titulo.includes('Caso práctico: '));
    const decisiones = casos.flatMap(({ contenido_texto = '' }) =>
      [...contenido_texto.matchAll(/<h3>.*?<\/h3><ol>(.*?)<\/ol>/gs)].map(([, lista = '']) => {
        const opciones = [...lista.matchAll(/<li>(.*?)<blockquote>/gs)].map(([, o = '']) => o);
        return {
          opciones: opciones.map((o) => o.replace(/<[^>]+>/g, '')),
          correcta: opciones.findIndex((o) => o.startsWith('<strong>')),
        };
      }),
    );
    expect(decisiones).toHaveLength(CURSOS.length * 6);
    for (const { opciones } of decisiones) expect(new Set(opciones).size).toBe(3);
    const largas = decisiones.filter((d) => esLaMasLarga(d.opciones, d.correcta)).length;
    expect(largas / decisiones.length).toBeLessThan(0.4);
  });

  it('preguntas de los videos: la correcta no suele ser la más larga', () => {
    const claves = lecciones.flatMap(({ codigo, titulo, contenido_texto, video }) => {
      if (contenido_texto !== undefined) return [];
      const v = video ?? VIDEOS.find((x) => x.curso === codigo && x.leccion === titulo);
      return v ? [v.s3_key] : [titulo];
    });
    // Ningún video se repite entre cursos ni entre partes.
    expect(claves).toHaveLength(CURSOS.length * 2);
    expect(new Set(claves).size).toBe(claves.length);
    const preguntas = claves.flatMap(
      (clave) =>
        JSON.parse(
          readFileSync(
            resolve(videosWeb, clave.replace('muestra/', '').replace('.mp4', '.preguntas.json')),
            'utf8',
          ),
        ) as { opciones: string[]; correcta: number }[],
    );
    const largas = preguntas.filter((p) => esLaMasLarga(p.opciones, p.correcta)).length;
    expect(largas / preguntas.length).toBeLessThan(0.4);
  });
});

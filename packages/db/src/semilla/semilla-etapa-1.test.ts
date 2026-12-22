import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TRABAJADORES } from './datos-etapa-0.js';
import {
  CALIFICACIONES,
  CURSOS,
  EVALUACION_SEMILLA,
  LECCIONES_POR_CURSO,
  RECURSOS_MUESTRA,
  leccionesDelModulo,
} from './datos-etapa-1.js';
import { duraciones, estadoMatricula, notasDeIntentos } from './semilla-etapa-1.js';
import { CURSOS_CATALOGO } from './datos-catalogo.js';
import { VIDEOS } from './datos-videos.js';

// Datos de la semilla de la etapa 1 (#164) frente a la especificación y al Excel (DF §12).

const raiz = resolve(import.meta.dirname, '../../../..');
const normalizar = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

describe('Cursos de la semilla de la etapa 1 (#164)', () => {
  it('son los 6 cursos del catálogo general con códigos válidos (RN-CUR-08) y títulos únicos (RN-CUR-01)', () => {
    expect(CURSOS.map((c) => c.codigo)).toEqual(['SST', 'EPP', 'ALT', 'LOTO', 'INC', 'RCP']);
    for (const c of CURSOS) {
      expect(c.codigo).toMatch(/^[A-Z0-9]{2,6}$/);
      expect(c.titulo.length).toBeGreaterThanOrEqual(5);
      expect(c.titulo.length).toBeLessThanOrEqual(120);
      // RN-CUR-02: descripción de al menos 30 caracteres; contenido marcado como muestra (#24).
      expect(c.descripcion.length).toBeGreaterThanOrEqual(30);
      expect(c.descripcion.startsWith('[MUESTRA]')).toBe(true);
      expect(existsSync(resolve(raiz, 'apps/web/public', `.${c.portada}`)), c.portada).toBe(true);
    }
    expect(new Set(CURSOS.map((c) => c.titulo)).size).toBe(6);
  });

  it('los obligatorios son los del Excel: SST, EPP e INC', () => {
    expect(CURSOS.filter((c) => c.obligatorio).map((c) => c.codigo)).toEqual(['SST', 'EPP', 'INC']);
  });

  it('cada curso tiene 20 lecciones cuya duración suma la del curso', () => {
    for (const c of CURSOS) {
      const lecciones = c.modulos.flatMap((m) => leccionesDelModulo(m));
      expect(lecciones).toHaveLength(LECCIONES_POR_CURSO);
      expect(duraciones(c.duracion_min, LECCIONES_POR_CURSO).reduce((a, b) => a + b, 0)).toBe(
        c.duracion_min,
      );
      for (const l of lecciones) {
        expect(l.titulo.length).toBeLessThanOrEqual(120);
        expect(l.titulo.startsWith('[MUESTRA]')).toBe(true);
        // RN-CUR-09: el enlace es https; sesion_vivo no se usa (decisión #18).
        if (l.tipo === 'enlace') expect(l.url).toMatch(/^https:\/\//);
      }
    }
  });

  it('RN-BAN-02, RN-BAN-03 y RN-BAN-05: preguntas válidas y sin enunciados repetidos en cada banco', () => {
    for (const c of CURSOS) {
      expect(c.preguntas.length).toBeGreaterThanOrEqual(10);
      expect(c.preguntas.length).toBeGreaterThanOrEqual(EVALUACION_SEMILLA.cantidad_sorteo);
      expect(new Set(c.preguntas.map((p) => normalizar(p.enunciado))).size).toBe(
        c.preguntas.length,
      );
      for (const p of c.preguntas) {
        expect(p.enunciado.startsWith('[MUESTRA]')).toBe(true);
        expect(p.enunciado.length).toBeGreaterThanOrEqual(10);
        expect(p.enunciado.length).toBeLessThanOrEqual(500);
        expect(p.retroalimentacion.length).toBeLessThanOrEqual(500);
        for (const a of p.alternativas) expect(a.length).toBeLessThanOrEqual(250);
        if (p.tipo === 'verdadero_falso') {
          expect(p.alternativas).toEqual(['Verdadero', 'Falso']);
          expect(p.correctas).toHaveLength(1);
        } else {
          expect(p.alternativas.length).toBeGreaterThanOrEqual(3);
          expect(p.alternativas.length).toBeLessThanOrEqual(4);
          if (p.tipo === 'unica') expect(p.correctas).toHaveLength(1);
          else expect(p.correctas.length).toBeGreaterThanOrEqual(2);
        }
        for (const i of p.correctas) expect(p.alternativas[i]).toBeDefined();
      }
    }
  });

  it('RN-EVA-01: la evaluación sortea entre 5 y 50 preguntas', () => {
    expect(EVALUACION_SEMILLA.cantidad_sorteo).toBeGreaterThanOrEqual(5);
    expect(EVALUACION_SEMILLA.cantidad_sorteo).toBeLessThanOrEqual(50);
  });

  it('el PDF de muestra existe y su tamaño es el del recurso', () => {
    const pdf = resolve(raiz, 'packages/db/muestras/documento-muestra.pdf');
    expect(BigInt(statSync(pdf).size)).toBe(RECURSOS_MUESTRA.pdf.bytes);
  });

  it.each(VIDEOS.map((v) => [v.curso, v] as const))(
    'T-112, T-121: el video de %s y sus subtítulos existen, con el tamaño del recurso y su lección en el curso',
    (_, v) => {
      const archivo = (clave: string) =>
        resolve(
          raiz,
          clave.endsWith('.mp4') ? 'apps/web/public/muestra/videos' : 'packages/db/muestras',
          clave.replace('muestra/', ''),
        );
      expect(BigInt(statSync(archivo(v.s3_key)).size)).toBe(v.bytes);
      const vtt = readFileSync(archivo(v.vtt_key), 'utf8');
      expect(vtt.startsWith('WEBVTT')).toBe(true);
      expect(v.transcripcion).toMatch(/Voz generada por computadora\.$/);
      const base = CURSOS.find((c) => c.codigo === v.curso);
      const titulos =
        base?.modulos.flatMap((m) => leccionesDelModulo(m).map((l) => l.titulo)) ??
        CURSOS_CATALOGO.find((c) => c.codigo === v.curso)?.contenido.flatMap((m) =>
          m.lecciones.map((l) => l.titulo),
        );
      if (v.crearLeccion === true) expect(titulos).not.toContain(v.leccion);
      else expect(titulos).toContain(v.leccion);
    },
  );
});

describe('Matrículas de Empresa Andina según el Excel (#164)', () => {
  it('son las 247 filas de los 48 trabajadores de la semilla de la etapa 0', () => {
    expect(CALIFICACIONES).toHaveLength(247);
    const dnis = new Set(TRABAJADORES.map((t) => t.nro_documento));
    expect(new Set(CALIFICACIONES.map((f) => f[0])).size).toBe(48);
    for (const f of CALIFICACIONES) expect(dnis.has(f[0]), f[0]).toBe(true);
    // Una matrícula por trabajador y curso.
    expect(new Set(CALIFICACIONES.map((f) => `${f[0]}|${f[1]}`)).size).toBe(247);
    // El avance va de 5 en 5 % (20 lecciones) y las notas son enteras de 0 a 20.
    for (const [, , avance, nota] of CALIFICACIONES) {
      expect(avance % 5).toBe(0);
      if (nota !== null) expect(Number.isInteger(nota) && nota >= 0 && nota <= 20).toBe(true);
    }
  });

  it('decisión #29: «Desaprobado» con intentos disponibles es completado; con 3, desaprobado', () => {
    expect(estadoMatricula(['1', 'SST', 100, 12, 1, 'desaprobado', '2026-06-15'])).toBe(
      'completado',
    );
    expect(estadoMatricula(['1', 'SST', 100, 12, 2, 'desaprobado', '2026-06-15'])).toBe(
      'completado',
    );
    expect(estadoMatricula(['1', 'SST', 100, 13, 3, 'desaprobado', '2026-06-15'])).toBe(
      'desaprobado',
    );
    expect(estadoMatricula(['1', 'SST', 100, 15, 1, 'por_vencer', '2025-12-11'])).toBe('aprobado');
    expect(estadoMatricula(['1', 'SST', 100, 19, 1, 'vencido', '2025-11-13'])).toBe('vencido');
    expect(estadoMatricula(['1', 'SST', 55, null, null, 'en_curso', null])).toBe('en_curso');
  });

  it('RN-EVA-08: la nota final es la mejor de los intentos y los anteriores no aprobaron', () => {
    expect(notasDeIntentos(17, 1)).toEqual([17]);
    expect(notasDeIntentos(16, 3)).toEqual([13, 13, 16]);
    expect(notasDeIntentos(11, 3)).toEqual([8, 9, 11]);
    for (const [, , , nota, intentos] of CALIFICACIONES) {
      if (nota === null || intentos === null) continue;
      const notas = notasDeIntentos(nota, intentos);
      expect(Math.max(...notas)).toBe(nota);
      expect(notas.slice(0, -1).every((n) => n < EVALUACION_SEMILLA.nota_minima)).toBe(true);
    }
  });
});

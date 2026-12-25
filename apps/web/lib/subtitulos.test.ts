import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { leerVtt, textoEn } from './subtitulos';

describe('T-153 · lectura de subtítulos', () => {
  it('lee tiempos con y sin horas, varias filas y etiquetas; ignora las notas', () => {
    const l = leerVtt(
      'WEBVTT\r\n\r\nNOTE nada\r\n\r\n1\r\n00:01.500 --> 00:02.000 align:center\r\n<v Ana>Hola</v>\r\nRaúl\r\n\r\n01:00:00.000 --> 01:00:01.000\r\nFin',
    );
    expect(l).toEqual([
      { desde: 1.5, hasta: 2, texto: 'Hola\nRaúl' },
      { desde: 3600, hasta: 3601, texto: 'Fin' },
    ]);
    expect(textoEn(l, 1.5)).toBe('Hola\nRaúl');
    expect(textoEn(l, 2)).toBe('');
  });

  const carpeta = resolve(import.meta.dirname, '../../../packages/db/muestras');
  const archivos = readdirSync(carpeta).filter(
    (f) => f.endsWith('.vtt') && f !== 'video-muestra.es.vtt',
  );
  it.each(archivos)('%s: líneas en orden, cortas y con texto', (archivo) => {
    const l = leerVtt(readFileSync(resolve(carpeta, archivo), 'utf8'));
    expect(l.length).toBeGreaterThan(10);
    l.forEach((x, i) => {
      expect(x.hasta).toBeGreaterThan(x.desde);
      expect(x.desde).toBeGreaterThanOrEqual(l[i - 1]?.hasta ?? 0);
      expect(x.texto.length).toBeLessThan(120);
    });
  });
});

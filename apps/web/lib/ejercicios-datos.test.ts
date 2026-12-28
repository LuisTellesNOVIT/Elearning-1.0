import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type EjerciciosCurso, mezclar } from './ejercicios';

const CARPETA = 'public/ejercicios';
const CODIGOS = [
  'ALT COMITE CONF DATOS EPP ERGO ESTRES EVAC EXCAV FATIGA HOSTIG INC INCID IPERC IZAJE LIDER LOTO',
  'MANDEF MANOS MATPEL MONTAC ORDEN PREV RCP RESP RISST RUIDO SOL SST TCAL',
  // Salud para afiliados y sus familias (T-174).
  'ANEMIA ANIMO CHEQ DIABET INFART PRESIO',
]
  .join(' ')
  .split(' ')
  .sort();

describe('T-155 #592 · datos de los ejercicios interactivos', () => {
  it('los 36 cursos completos tienen ejercicios', () => {
    expect(readdirSync(CARPETA).sort()).toEqual(CODIGOS);
  });

  it.each(CODIGOS)('%s: formato completo, con sus dibujos', (codigo) => {
    const d = JSON.parse(
      readFileSync(`${CARPETA}/${codigo}/ejercicio.json`, 'utf8'),
    ) as EjerciciosCurso;
    expect(d.codigo).toBe(codigo);
    // La semilla lo copia como HTML: el texto no lleva marcas.
    expect(JSON.stringify(d)).not.toMatch(/[<>&]|obrero/i);

    const { puntos, titulo, pista } = d.peligros;
    expect(puntos.filter((p) => p.peligro)).toHaveLength(4);
    expect(puntos).toHaveLength(6);
    expect(titulo).toContain('4 peligros');
    expect(pista).toBeTruthy();
    for (const { caja } of puntos) {
      const [x, y, ancho, alto] = caja;
      expect(Math.min(x - ancho / 2, y - alto / 2)).toBeGreaterThanOrEqual(-2);
      expect(Math.max(x + ancho / 2, y + alto / 2)).toBeLessThanOrEqual(102);
    }

    const { pasos } = d.pasos;
    expect([5, 6]).toContain(pasos.length);
    expect(new Set(pasos.map((p) => p.titulo)).size).toBe(pasos.length);
    expect(pasos.every((p) => p.texto && p.porque)).toBe(true);

    const { decisiones } = d.decidir;
    expect(decisiones).toHaveLength(2);
    for (const { opciones } of decisiones) {
      expect(opciones).toHaveLength(3);
      expect(opciones.filter((o) => o.correcta)).toHaveLength(1);
    }
    const imagenes = decisiones.flatMap((x) => [x.imagen, ...x.opciones.map((o) => o.imagen)]);
    for (const i of [d.peligros.imagen, ...imagenes]) {
      expect(existsSync(`${CARPETA}/${codigo}/${i}`), i).toBe(true);
    }
  });

  it('los pasos se muestran desordenados y completos', () => {
    for (const n of [5, 6]) {
      const m = mezclar(n);
      expect(m[0]).not.toBe(0);
      expect([...m].sort()).toEqual(Array.from({ length: n }, (_, i) => i));
    }
  });
});

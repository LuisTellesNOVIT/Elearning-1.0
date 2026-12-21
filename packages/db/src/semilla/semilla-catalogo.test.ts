import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORIAS, CURSOS, EVALUACION_SEMILLA } from './datos-etapa-1.js';
import { CURSOS_CATALOGO, RUTAS_CATALOGO } from './datos-catalogo.js';
import { verificarEntornoSemilla } from './semilla.js';

// Datos del catálogo del prototipo (T-87, #458) frente a la especificación y al prototipo.

const raiz = resolve(import.meta.dirname, '../../../..');
const creditos = readFileSync(resolve(raiz, 'apps/web/public/muestra/cursos/CREDITOS.md'), 'utf8');
const prototipo = readFileSync(
  resolve(raiz, 'docs/especificacion/prototipo/NOVIT Learning.dc.html'),
  'utf8',
);
const normalizar = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** COURSES del prototipo: título, categoría, duración en minutos, obligatorio y solo lectura. */
const DEL_PROTOTIPO = [
  ...prototipo.matchAll(
    /\{ t: '([^']+)',(?: ph: '[^']+',)? cat: '([^']+)',.*meta: '([^']+)'.*\},/g,
  ),
].map(([fila, titulo, categoria, meta]) => {
  const horas = Number(/(\d+) h/.exec(meta ?? '')?.[1] ?? 0);
  const minutos = Number(/(\d+) min/.exec(meta ?? '')?.[1] ?? 0);
  return {
    titulo,
    categoria: categoria === 'Alto riesgo' ? 'Seguridad' : categoria,
    alto_riesgo: categoria === 'Alto riesgo',
    duracion_min: horas * 60 + minutos,
    obligatorio: fila.includes('obl: true'),
    lectura: fila.includes('pdfCourse: true'),
  };
});

describe('Cursos del catálogo del prototipo (#458)', () => {
  it('con los 6 de la semilla son los 18 del prototipo, con su categoría, duración y obligatorio', () => {
    expect(DEL_PROTOTIPO).toHaveLength(18);
    expect([...CURSOS, ...CURSOS_CATALOGO].map((c) => c.titulo).sort()).toEqual(
      DEL_PROTOTIPO.map((c) => c.titulo).sort(),
    );
    for (const c of CURSOS_CATALOGO) {
      const { lectura, ...datos } = DEL_PROTOTIPO.find((p) => p.titulo === c.titulo) ?? {};
      expect(c).toMatchObject(datos);
      expect(c.contenido.flatMap((m) => m.lecciones)).toHaveLength(lectura === true ? 3 : 5);
    }
  });

  it('códigos únicos y válidos (RN-CUR-08), ids fijos únicos y categorías del modelo', () => {
    const codigos = [...CURSOS, ...CURSOS_CATALOGO].map((c) => c.codigo);
    expect(new Set(codigos).size).toBe(18);
    for (const codigo of codigos) expect(codigo).toMatch(/^[A-Z0-9]{2,6}$/);
    const ids = [...CURSOS_CATALOGO, ...RUTAS_CATALOGO].map((x) => x.id);
    expect(new Set(ids).size).toBe(18);
    const categorias: string[] = CATEGORIAS.map((c) => c.nombre);
    for (const c of CURSOS_CATALOGO) expect(categorias).toContain(c.categoria);
  });

  it.each(CURSOS_CATALOGO.map((c) => [c.codigo, c] as const))(
    '%s: ficha dentro de los límites (RN-CUR-02, RN-CUR-11), todo «[MUESTRA]» y con portada propia',
    (_codigo, c) => {
      expect(c.descripcion).toMatch(/^\[MUESTRA\] .{30,}/);
      expect(c.aprendizajes?.length).toBeGreaterThanOrEqual(3);
      expect(c.aprendizajes?.length).toBeLessThanOrEqual(8);
      for (const a of c.aprendizajes ?? []) expect(a.length).toBeLessThanOrEqual(200);
      expect(c.habilidades?.length).toBeGreaterThanOrEqual(1);
      expect(c.habilidades?.length).toBeLessThanOrEqual(10);
      for (const h of c.habilidades ?? []) expect(h.length).toBeLessThanOrEqual(40);
      for (const m of c.contenido) {
        expect(m.titulo).toMatch(/^\[MUESTRA\] /);
        for (const l of m.lecciones) {
          expect(l.titulo).toMatch(/^\[MUESTRA\] /);
          expect(l.titulo.length).toBeLessThanOrEqual(120);
          if (l.tipo === 'texto') expect(l.contenido_texto).toContain('[MUESTRA]');
          // Las lecciones salen del prototipo, salvo las de los tres cursos de lectura.
          if (c.contenido.length > 1) {
            expect(prototipo).toContain(`'${l.titulo.replace('[MUESTRA] ', '')}'`);
          }
        }
      }
      const portada = resolve(raiz, 'apps/web/public', `.${c.portada}`);
      expect(existsSync(portada), c.portada).toBe(true);
      // T-91: foto JPEG liviana (< 150 KB) con su crédito en CREDITOS.md.
      expect(c.portada).toMatch(/^\/muestra\/cursos\/[a-z]+\.jpg$/);
      const foto = readFileSync(portada);
      expect([...foto.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
      expect(foto.length).toBeLessThan(150_000);
      expect(creditos).toContain(`\`${c.portada.split('/').pop() ?? ''}\``);
    },
  );

  it.each(CURSOS_CATALOGO.map((c) => [c.codigo, c] as const))(
    '%s: banco de 60 preguntas válidas (RN-BAN-02 a 05) que alcanza para 3 sorteos sin repetir (RN-BAN-07, T-104)',
    (_codigo, { preguntas }) => {
      expect(preguntas).toHaveLength(60);
      expect(preguntas.length).toBeGreaterThanOrEqual(EVALUACION_SEMILLA.cantidad_sorteo);
      expect(new Set(preguntas.map((p) => normalizar(p.enunciado))).size).toBe(60);
      for (const p of preguntas) {
        expect(p.enunciado).toMatch(/^\[MUESTRA\] .{10,480}$/);
        expect(p.retroalimentacion.length).toBeLessThanOrEqual(500);
        expect(new Set(p.alternativas).size).toBe(p.alternativas.length);
        for (const a of p.alternativas) {
          expect(a.length).toBeGreaterThanOrEqual(1);
          expect(a.length).toBeLessThanOrEqual(250);
        }
        for (const i of p.correctas) expect(p.alternativas[i]).toBeDefined();
        if (p.tipo === 'verdadero_falso') {
          expect(p.alternativas).toEqual(['Verdadero', 'Falso']);
          expect(p.correctas).toHaveLength(1);
        } else {
          expect([3, 4]).toContain(p.alternativas.length);
          if (p.tipo === 'unica') expect(p.correctas).toHaveLength(1);
          else expect(p.correctas.length).toBeGreaterThanOrEqual(2);
        }
      }
    },
  );
});

describe('Rutas del catálogo (#458)', () => {
  it('son seis, en el orden del pedido, con cursos que existen y sin repetir (RN-RUT-01, T-103 #497)', () => {
    expect(RUTAS_CATALOGO.map((r) => [r.nombre, r.cursos])).toEqual([
      ['Seguridad en construcción', ['EPP', 'ALT', 'LOTO', 'SST']],
      ['Respuesta ante emergencias', ['RCP', 'INC', 'EVAC']],
      ['Salud ocupacional', ['ERGO', 'RESP', 'RUIDO', 'FATIGA']],
      [
        'Ruta del operario · Seguridad en el puesto de trabajo',
        ['PREV', 'EPP', 'ALT', 'LOTO', 'CONF', 'MANDEF', 'MATPEL'],
      ],
      [
        'Ruta del jefe · Liderazgo en prevención',
        ['SST', 'RISST', 'TCAL', 'RCP', 'INC', 'EVAC', 'FATIGA'],
      ],
      [
        'Ruta del gerente · Gestión de la SST en la empresa',
        ['SST', 'RISST', 'DATOS', 'ERGO', 'RESP', 'RUIDO'],
      ],
    ]);
    const codigos = new Set([...CURSOS, ...CURSOS_CATALOGO].map((c) => c.codigo));
    for (const r of RUTAS_CATALOGO) {
      for (const c of r.cursos) expect(codigos.has(c), c).toBe(true);
      expect(new Set(r.cursos).size).toBe(r.cursos.length);
    }
  });
});

describe('Orden de los cursos entre rutas (P-189 #500, RN-RUT-04)', () => {
  it('ningún par de cursos va en orden contrario en dos rutas (los prerrequisitos no se cruzan)', () => {
    const cruces: string[] = [];
    for (const [i, a] of RUTAS_CATALOGO.entries()) {
      for (const b of RUTAS_CATALOGO.slice(i + 1)) {
        const comunes = a.cursos.filter((c) => b.cursos.includes(c));
        for (const [k, x] of comunes.entries()) {
          for (const y of comunes.slice(k + 1)) {
            // En `a`, x va antes que y; en `b` no puede ir después.
            if (b.cursos.indexOf(x) > b.cursos.indexOf(y)) {
              cruces.push(`${x} y ${y}: «${a.nombre}» y «${b.nombre}»`);
            }
          }
        }
      }
    }
    expect(cruces).toEqual([]);
  });
});

describe('Comando semilla:catalogo (#458)', () => {
  const comando = readFileSync(resolve(import.meta.dirname, 'ejecutar-catalogo.ts'), 'utf8');

  it('comprueba el entorno antes de conectarse y no ejecuta la semilla base', () => {
    expect(comando.indexOf('verificarEntornoSemilla(process.env)')).toBeGreaterThan(0);
    expect(comando.indexOf('verificarEntornoSemilla(process.env)')).toBeLessThan(
      comando.indexOf('crearClientePrisma()'),
    );
    expect(comando).not.toMatch(/cargarSemilla\(|cargarSemillaEtapa/);
  });

  it('se rechaza en producción (decisión #24)', () => {
    expect(() => {
      verificarEntornoSemilla({ APP_ENTORNO: 'produccion' });
    }).toThrow('Nunca en producción');
    expect(() => {
      verificarEntornoSemilla({ APP_ENTORNO: 'pruebas', VERCEL_ENV: 'production' });
    }).toThrow('producción de Vercel');
  });
});

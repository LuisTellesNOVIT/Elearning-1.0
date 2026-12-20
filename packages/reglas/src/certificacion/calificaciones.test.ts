import { describe, expect, it } from 'vitest';
import type { EstadoVisible } from '../matricula/matricula.js';
import {
  agruparPorTrabajador,
  COLUMNAS_CALIFICACIONES,
  distribucion,
  exportacionPorCorreo,
  type FilaCalificaciones,
  filtrarCalificaciones,
  generarCsvCalificaciones,
  neutralizarFormula,
  hayFiltros,
  indicadores,
  ordenarFilas,
  rangoDeNota,
  resumenCalificaciones,
  textoEstado,
  transicionExportacion,
  valoresCsv,
} from './calificaciones.js';

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
let n = 0;

function fila(d: Partial<FilaCalificaciones> & { estado: EstadoVisible }): FilaCalificaciones {
  n += 1;
  return {
    matricula_id: `m${n}`,
    usuario_id: d.usuario_id ?? `u${n}`,
    nro_documento: d.nro_documento ?? String(40000000 + n),
    trabajador: d.trabajador ?? `Trabajador ${n}`,
    cargo: 'Soldador',
    sede_id: d.sede_id ?? 's-lima',
    sede: d.sede ?? 'Planta Lima',
    empresa_id: 'e1',
    empresa: 'Empresa Andina S.A.C.',
    curso_id: d.curso_id ?? 'c-sst',
    curso: d.curso ?? 'Seguridad y Salud en el Trabajo (SST)',
    obligatorio: true,
    avance_pct: 100,
    nota_final: null,
    nota_minima: 14,
    intentos: 0,
    fecha_limite: null,
    puede_rendir_desde: null,
    fecha_evaluacion: null,
    vence_en: null,
    dias_para_vencer: null,
    certificado_id: null,
    certificado_codigo: null,
    certificado_revocado: false,
    recertificacion: null,
    ...d,
  };
}

describe('P-107 (#205) · indicadores y distribución', () => {
  it('CP-CAL-10: notas decimales y nota mínima propia', () => {
    const filas = [
      fila({ estado: 'desaprobado', nota_final: 10.5 }),
      fila({ estado: 'desaprobado', nota_final: 13.9 }),
      fila({ estado: 'aprobado', nota_final: 14.0 }),
      fila({ estado: 'aprobado', nota_final: 17.0 }),
      fila({ estado: 'desaprobado', nota_final: 15.0, nota_minima: 16.0 }),
    ];
    expect(distribucion(filas).map((d) => d.cantidad)).toEqual([1, 1, 2, 1]);
    const i = indicadores(filas);
    expect(i.aprobacion_pct).toBe(40);
    expect(i.aprobados).toBe(2);
    expect(i.evaluaciones).toBe(5);
    expect(i.promedio).toBe(14.1);
  });

  it('P-107 punto 5: los bordes de los rangos con decimales', () => {
    expect([0, 10.9, 11, 13.9, 14, 16.9, 17, 20].map(rangoDeNota)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
  });

  it('CP-CAL-01: desaprobados, recertificación y pendientes', () => {
    const i = indicadores([
      fila({ estado: 'vencido', nota_final: 15 }),
      fila({ estado: 'por_vencer', nota_final: 16 }),
      fila({ estado: 'por_vencer', nota_final: 18 }),
      fila({ estado: 'desaprobado', nota_final: 9 }),
      fila({ estado: 'en_curso' }),
      fila({ estado: 'no_iniciado' }),
      fila({ estado: 'no_iniciado' }),
    ]);
    expect(i.desaprobados).toBe(1);
    expect(i.recertificacion).toEqual({ total: 3, vencidos: 1, por_vencer: 2 });
    expect(i.pendientes).toEqual({ total: 3, en_curso: 1, no_iniciado: 2 });
    expect(indicadores([]).promedio).toBeNull();
    expect(indicadores([]).aprobacion_pct).toBeNull();
  });
});

describe('RN-CER-07 · filtros y «Requieren acción»', () => {
  const filas = [
    fila({
      estado: 'vencido',
      trabajador: 'Silvia Ponce',
      nro_documento: '47706962',
      curso_id: 'c-alt',
      curso: 'Trabajos en altura',
    }),
    fila({ estado: 'desaprobado', trabajador: 'Norma Quispe Huamán' }),
    fila({
      estado: 'por_vencer',
      trabajador: 'David Pari',
      sede_id: 's-adm',
      sede: 'Administración',
    }),
    fila({
      estado: 'aprobado',
      trabajador: 'Beatriz Ñahui',
      curso_id: 'c-alt',
      curso: 'Trabajos en altura',
    }),
    fila({ estado: 'en_curso', trabajador: 'César Linares' }),
  ];

  it('RN-CER-07: «Requieren acción» = Vencido + Desaprobado + Por vencer', () => {
    const r = filtrarCalificaciones(filas, { estado: 'requieren_accion' });
    expect(r.map((f) => f.estado).sort()).toEqual(['desaprobado', 'por_vencer', 'vencido']);
  });

  it('CP-CAL-03: buscar por DNI trae solo a Silvia Ponce', () => {
    const r = filtrarCalificaciones(filas, { q: '47706962' });
    expect(r.map((f) => f.trabajador)).toEqual(['Silvia Ponce']);
  });

  it('buscar por nombre sin tildes ni mayúsculas', () => {
    expect(filtrarCalificaciones(filas, { q: 'nahui' }).map((f) => f.trabajador)).toEqual([
      'Beatriz Ñahui',
    ]);
    expect(filtrarCalificaciones(filas, { q: 'QUISPE huaman' })).toHaveLength(1);
  });

  it('CP-CAL-02: el gráfico por curso ignora el filtro de curso y el resto de la pantalla lo usa', () => {
    const r = resumenCalificaciones(filas, { curso_id: 'c-alt' });
    expect(r.filas_filtradas).toBe(2);
    expect(r.filas_total).toBe(5);
    expect(r.por_curso.map((c) => c.id).sort()).toEqual(['c-alt', 'c-sst']);
    expect(r.por_sede.map((s) => s.id)).toEqual(['s-lima']);
    expect(r.hay_filtros).toBe(true);
    // Los chips de estado cuentan sin el filtro de estado.
    const chips = resumenCalificaciones(filas, { estado: 'aprobado' }).estados;
    expect(chips.find((c) => c.estado === 'todos')?.cantidad).toBe(5);
    expect(chips.find((c) => c.estado === 'requieren_accion')?.cantidad).toBe(3);
  });

  it('sin filtros no aparece «Exportar solo lo filtrado»', () => {
    expect(hayFiltros({})).toBe(false);
    expect(hayFiltros({ estado: 'todos', q: '  ' })).toBe(false);
    expect(hayFiltros({ sede_id: 's' })).toBe(true);
  });
});

describe('P-107 punto 7 · orden y vista por trabajador', () => {
  it('CP-CAL-01: primero los que requieren acción, después por nombre', () => {
    const ana = 'u-ana';
    const filas = [
      fila({ estado: 'aprobado', trabajador: 'Ana Rojas', usuario_id: ana }),
      fila({ estado: 'aprobado', trabajador: 'Zoila Mamani', usuario_id: 'u-z' }),
      fila({
        estado: 'por_vencer',
        trabajador: 'Ana Rojas',
        usuario_id: ana,
        curso_id: 'c2',
        curso: 'RCP',
      }),
      fila({
        estado: 'desaprobado',
        trabajador: 'Luis Cárdenas',
        usuario_id: 'u-l',
        nota_final: 12,
      }),
      fila({ estado: 'en_curso', trabajador: 'Bruno Díaz', usuario_id: 'u-b' }),
    ];
    const t = agruparPorTrabajador(filas);
    expect(t.map((x) => x.trabajador)).toEqual([
      'Ana Rojas',
      'Luis Cárdenas',
      'Bruno Díaz',
      'Zoila Mamani',
    ]);
    expect(t[0]?.estado).toBe('por_vencer');
    expect(t[0]?.cursos_al_dia).toBe(2);
    expect(t[0]?.cursos).toHaveLength(2);
    expect(t[1]?.promedio).toBe(12);
    expect(
      ordenarFilas(filas)
        .map((f) => f.estado)
        .slice(0, 2),
    ).toEqual(['por_vencer', 'desaprobado']);
  });
});

describe('RN-CER-08 · columnas del Excel y del CSV', () => {
  it('RN-CER-08: columnas en el orden de la regla', () => {
    expect(COLUMNAS_CALIFICACIONES).toEqual([
      'DNI',
      'Trabajador',
      'Cargo',
      'Sede',
      'Curso',
      'Obligatorio',
      'Avance %',
      'Nota final (0-20)',
      'Intentos',
      'Estado',
      'Fecha de evaluación',
      'Vence recertificación',
      'Días para vencer',
      'Certificado',
    ]);
  });

  it('CP-CAL-07: «Desaprobado» con «Puede volver a rendir el {fecha}»', () => {
    const f = fila({
      estado: 'desaprobado',
      nota_final: 12,
      intentos: 1,
      // 05/12/2026 03:00 UTC = 04/12/2026 22:00 en Lima.
      puede_rendir_desde: new Date('2026-12-05T03:00:00Z'),
    });
    expect(textoEstado(f)).toBe('Desaprobado · Puede volver a rendir el 04/12/2026');
    expect(valoresCsv(f)[9]).toBe('Desaprobado · Puede volver a rendir el 04/12/2026');
  });

  it('CP-CAL-05: CSV con «;», UTF-8 con BOM, tildes y comillas', () => {
    const csv = generarCsvCalificaciones([
      fila({
        estado: 'vencido',
        trabajador: 'Beatriz Ñahui',
        nro_documento: '42810343',
        curso: 'Primeros auxilios y RCP',
        nota_final: 19,
        intentos: 1,
        fecha_evaluacion: dia('2025-11-13'),
        vence_en: dia('2026-11-13'),
        dias_para_vencer: -21,
        certificado_codigo: 'FS-RCP-2025-7KQ2M9XA',
      }),
      fila({
        estado: 'vencido',
        certificado_codigo: 'FS-SST-2025-AAAAAAAA',
        certificado_revocado: true,
        cargo: 'Jefe "A"',
      }),
    ]);
    expect(csv.startsWith('\uFEFF"DNI";"Trabajador";"Cargo"')).toBe(true);
    const lineas = csv.slice(1).trimEnd().split('\r\n');
    expect(lineas).toHaveLength(3);
    expect(lineas[1]).toBe(
      '"42810343";"Beatriz Ñahui";"Soldador";"Planta Lima";"Primeros auxilios y RCP";"Sí";"100";"19.0";"1";"Vencido";"13/11/2025";"13/11/2026";"-21";"FS-RCP-2025-7KQ2M9XA"',
    );
    expect(lineas[2]).toContain('"Jefe ""A"""');
    expect(lineas[2]?.endsWith('"Revocado"')).toBe(true);
  });

  it('CP-CAL-05 (#95 B6): el CSV neutraliza las fórmulas de los textos libres', () => {
    for (const v of ['=HYPERLINK("http://x","clic")', '+51', '-1+1', '@SUMA(A1)', '\tx', '\rx']) {
      expect(neutralizarFormula(v)).toBe(`'${v}`);
    }
    for (const v of ['Planta Lima', '-21', '16.5', '', 'a=b'])
      expect(neutralizarFormula(v)).toBe(v);
    const csv = generarCsvCalificaciones([
      fila({
        estado: 'aprobado',
        sede: '=HYPERLINK("http://malo.pe","Ver")',
        cargo: '@Jefe',
        curso: '+SST',
      }),
    ]);
    const linea = csv.slice(1).trimEnd().split('\r\n')[1];
    expect(linea).toContain('"\'=HYPERLINK(""http://malo.pe"",""Ver"")"');
    expect(linea).toContain('"\'@Jefe"');
    expect(linea).toContain('"\'+SST"');
  });
});

describe('RN-CER-09 · exportación', () => {
  it('RN-CER-09: más de 5,000 filas se avisan por correo', () => {
    expect(exportacionPorCorreo(5000)).toBe(false);
    expect(exportacionPorCorreo(5001)).toBe(true);
  });

  it('08 · exportación: pendiente → procesando → lista | fallida; otra, TRANSICION_INVALIDA', () => {
    expect(transicionExportacion('pendiente', 'procesando').ok).toBe(true);
    expect(transicionExportacion('procesando', 'lista').ok).toBe(true);
    expect(transicionExportacion('procesando', 'fallida').ok).toBe(true);
    const r = transicionExportacion('lista', 'procesando');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe('TRANSICION_INVALIDA');
    expect(transicionExportacion('pendiente', 'lista').ok).toBe(false);
  });
});

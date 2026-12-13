import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { COLUMNAS_TRABAJADORES, generarExcelReporteAvance } from './excel-reporte-avance.js';
import { nombreArchivoReporte } from './exportaciones-reporte.service.js';
import { LOGO_FESEGUROS_PNG_BASE64 } from './marca-pdf.js';
import { generarPdfReporteAvance } from './pdf-reporte-avance.js';
import { limiteDelBarrido } from './programados.service.js';
import type { ReporteAvanceRespuesta } from './reporte-avance.dto.js';
import { siguienteBarrido } from './reportes-programados.tarea.js';

const cumplimiento = (cumplen: number, asignados: number) => ({
  cumplen,
  asignados,
  porcentaje: Math.round((cumplen / asignados) * 100),
});

/** Reporte de ejemplo con 12 trabajadores (más que la muestra de 10 del PDF). */
function reporte(): ReporteAvanceRespuesta {
  const trabajadores = Array.from({ length: 12 }, (_, k) => ({
    usuario_id: `u${k}`,
    nombre: k === 0 ? 'Ñusta Ccori Huamán 😀' : `Trabajador ${k}`,
    nro_documento: String(40_000_000 + k),
    cargo: 'Operario de planta',
    sede: 'Planta Lima',
    area: 'Operaciones',
    empresa: null,
    avance: cumplimiento(k % 3, 2),
    por_vencer: k % 2,
    nota_promedio: k === 1 ? null : 15.5,
    estado:
      k % 3 === 0
        ? { codigo: 'vencido', etiqueta: 'Vencido' }
        : k % 3 === 1
          ? { codigo: 'atrasado', etiqueta: 'Atrasado' }
          : { codigo: 'al_dia', etiqueta: 'Al día' },
  }));
  return {
    emitido_en: '2026-12-13T15:00:00.000Z',
    fecha_corte: '2026-12-13',
    periodo: { desde: '2026-12-01', hasta: '2026-12-13' },
    alcance: 'empresa',
    empresa: { id: 'andina', razon_social: 'Empresa Andina S.A.C.', ruc: '20512345671' },
    indicadores: {
      cumplimiento: cumplimiento(86, 100),
      trabajadores: { trabajadores: 48, al_dia: 30 },
      con_cursos_vencidos: 7,
      vencimientos: { vencidos: 9, por_vencer: 5 },
      horas: { total: 120.5, por_trabajador: 2.5 },
      nota_promedio: 15.8,
      cursos_activos: { total: 6, obligatorios: 4 },
      certificados_vigentes: 140,
    },
    por_area: [
      {
        id: 'op',
        nombre: 'Operaciones',
        empresa_id: 'andina',
        empresa: 'Empresa Andina S.A.C.',
        trabajadores: 30,
        vencidos: 4,
        nota_promedio: 15.2,
        ...cumplimiento(50, 60),
      },
    ],
    por_sede: ['Planta Lima', 'Planta Arequipa', 'Unidad Cuajone', 'Planta Callao'].map(
      (nombre, k) => ({
        id: `s${k}`,
        nombre,
        empresa_id: 'andina',
        empresa: 'Empresa Andina S.A.C.',
        trabajadores: 12,
        vencidos: k,
        nota_promedio: 16,
        ...cumplimiento(20 - k, 24),
      }),
    ),
    cursos_criticos: [
      {
        curso_id: 'loto',
        titulo: 'Riesgo eléctrico y bloqueo LOTO',
        alto_riesgo: true,
        inscritos: 40,
        nota_promedio: 14.6,
        ...cumplimiento(24, 40),
      },
    ],
    trabajadores,
  };
}

describe('RN-REP-03 · PDF del reporte de avance (P-101 #199)', () => {
  it('CP-REP-08: marca FeSeguros, datos de la empresa, indicadores sin «vs mes anterior», muestra de 10 y pie de NOVIT', async () => {
    const { contenido, textos } = await generarPdfReporteAvance(reporte());
    expect(contenido.subarray(0, 5).toString()).toBe('%PDF-');
    const pdf = await PDFDocument.load(contenido);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(pdf.getTitle()).toBe('Reporte de avance de capacitación · Empresa Andina S.A.C.');
    const texto = textos.join('\n');
    for (const esperado of [
      'FeSeguros',
      'Escuela de Prevención',
      'REPORTE DE AVANCE DE CAPACITACIÓN',
      'Empresa Andina S.A.C.',
      'Periodo: 01 dic 2026 – 13 dic 2026 · Emitido: 13 dic 2026 · RUC 20512345671',
      '1. Indicadores clave (KPIs)',
      'Cumplimiento general',
      '86 %',
      'Trabajadores al día',
      'de 48',
      'Con cursos vencidos',
      'Cert. por vencer',
      'Horas de capacitación',
      '2.5 h por trabajador',
      'Nota promedio',
      '15.8/20',
      'Cursos activos',
      '4 obligatorios',
      'Certificados vigentes',
      '2. Cumplimiento por área',
      '3. Ranking de sedes',
      'Unidad Cuajone',
      '4. Cursos más críticos',
      'Riesgo eléctrico y bloqueo LOTO',
      '5. Detalle por trabajador (muestra)',
      'Muestra de 10 de 12 trabajadores. El detalle completo va en el Excel.',
      'Nota de cumplimiento.',
      'Plataforma operada por NOVIT Learning · Página 1 de ' + String(pdf.getPageCount()),
    ]) {
      expect(texto).toContain(esperado);
    }
    expect(texto).not.toMatch(/vs mes anterior/i);
    // Solo los 10 primeros del detalle.
    expect(texto).toContain('Trabajador 9');
    expect(texto).not.toContain('Trabajador 10');
    // Lo que Helvetica no escribe se reemplaza; el resto del nombre queda.
    expect(texto).toContain('Ñusta Ccori Huamán ?');
  });
});

describe('CP-REP-09 · Excel del reporte de avance (P-101 #199)', () => {
  it('hojas «Indicadores» y «Trabajadores»; todos los trabajadores con avance, por vencer, nota y estado', async () => {
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load((await generarExcelReporteAvance(reporte())) as unknown as ArrayBuffer);
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Indicadores', 'Trabajadores']);
    const t = libro.getWorksheet('Trabajadores');
    expect(t?.getRow(1).values).toEqual([undefined, ...COLUMNAS_TRABAJADORES]);
    expect(t?.actualRowCount).toBe(13);
    expect(t?.getRow(2).values).toEqual([
      undefined,
      '40000000',
      'Ñusta Ccori Huamán 😀',
      'Operario de planta',
      'Planta Lima',
      'Operaciones',
      0,
      2,
      0,
      0,
      15.5,
      'Vencido',
    ]);
    const i = libro.getWorksheet('Indicadores');
    expect(i?.getCell('A1').value).toBe(
      'Reporte de avance de capacitación · Empresa Andina S.A.C.',
    );
    expect(i?.getCell('A2').text).toContain('RUC 20512345671');
    expect(i?.getCell('A2').text).toContain('Plataforma operada por NOVIT Learning');
  });
});

describe('RN-REP-02 · barrido diario de los envíos programados', () => {
  it('el siguiente barrido es a las 08:00 de Lima (13:00 UTC), hoy si aún no pasó', () => {
    expect(siguienteBarrido(new Date('2026-12-14T12:00:00Z')).toISOString()).toBe(
      '2026-12-14T13:00:00.000Z',
    );
    expect(siguienteBarrido(new Date('2026-12-14T13:00:00Z')).toISOString()).toBe(
      '2026-12-15T13:00:00.000Z',
    );
    // 23:30 de Lima del domingo 13 (04:30 UTC del 14): el lunes 14 a las 08:00.
    expect(siguienteBarrido(new Date('2026-12-14T04:30:00Z')).toISOString()).toBe(
      '2026-12-14T13:00:00.000Z',
    );
  });

  it('si la plataforma lo dispara unos minutos antes de las 08:00, incluye las de las 08:00 de hoy', () => {
    expect(limiteDelBarrido(new Date('2026-12-14T12:55:00Z')).toISOString()).toBe(
      '2026-12-14T13:00:00.000Z',
    );
    expect(limiteDelBarrido(new Date('2026-12-14T13:10:00Z')).toISOString()).toBe(
      '2026-12-14T13:10:00.000Z',
    );
    expect(limiteDelBarrido(new Date('2026-12-14T08:00:00Z')).toISOString()).toBe(
      '2026-12-14T08:00:00.000Z',
    );
  });

  it('nombre del archivo con la empresa y la fecha de corte', () => {
    expect(nombreArchivoReporte('pdf', 'Empresa Andina S.A.C.', '2026-12-13')).toBe(
      'reporte-avance-empresa-andina-s-a-c-2026-12-13.pdf',
    );
  });
});

describe('RN-REP-03 · marca del PDF', () => {
  it('el logo embebido es el de apps/web/public/marca/feseguros-logo.png', () => {
    const ruta = fileURLToPath(
      new URL('../../../web/public/marca/feseguros-logo.png', import.meta.url),
    );
    expect(LOGO_FESEGUROS_PNG_BASE64).toBe(readFileSync(ruta).toString('base64'));
  });
});

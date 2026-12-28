import { fechaReporte, PIE_NOVIT, textoPeriodo } from '@novit/reglas';
import ExcelJS from 'exceljs';
import { libroDeMarca } from '../marcas/marca-documento.js';
import type { ReporteAvanceRespuesta } from './reporte-avance.dto.js';

/**
 * Excel del reporte de avance (RN-REP-03, P-101 #199, CP-REP-09): hoja «Indicadores» con los
 * indicadores de P-100 (#198), el cumplimiento por área, el ranking de sedes y los cursos críticos;
 * hoja «Trabajadores» con el detalle completo, uno por fila, con su avance, por vencer, nota
 * promedio y estado.
 */

export const HOJA_INDICADORES = 'Indicadores';
export const HOJA_TRABAJADORES = 'Trabajadores';

/** Encabezado de la hoja «Trabajadores», en la fila 1 para filtrar y ordenar. */
export const COLUMNAS_TRABAJADORES = [
  'DNI',
  'Trabajador',
  'Cargo',
  'Sede',
  'Área',
  'Cumplidos',
  'Asignados',
  'Avance %',
  'Por vencer',
  'Nota promedio',
  'Estado',
] as const;

const AZUL_MARCA = 'FF1B3A4B';
const ROJO = 'FFB42318';
const VERDE = 'FF0E7A56';
const AMBAR = 'FF8A4B06';

function encabezado(fila: ExcelJS.Row): void {
  fila.eachCell((celda) => {
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL_MARCA } };
    celda.alignment = { vertical: 'middle', wrapText: true };
  });
}

const porcentaje = (p: number | null): number | null => (p === null ? null : p / 100);

export async function generarExcelReporteAvance(
  r: ReporteAvanceRespuesta,
  marca?: string | null,
): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Escuela de Prevención FeSeguros';
  libro.created = new Date(r.emitido_en);

  // ── Indicadores ────────────────────────────────────────────────────────────
  const h = libro.addWorksheet(HOJA_INDICADORES);
  h.columns = [{ width: 34 }, { width: 16 }, { width: 16 }, { width: 14 }, { width: 14 }];
  h.getCell('A1').value = `Reporte de avance de capacitación · ${r.empresa?.razon_social ?? ''}`;
  h.getCell('A1').font = { bold: true, size: 14, color: { argb: AZUL_MARCA } };
  h.getCell('A2').value =
    `${r.empresa?.ruc === '' ? '' : `RUC ${r.empresa?.ruc ?? '—'} · `}Periodo: ${textoPeriodo(r.periodo)} · ` +
    `Emitido: ${fechaReporte(r.fecha_corte)} · Escuela de Prevención FeSeguros · ${PIE_NOVIT}`;
  h.getCell('A2').font = { size: 10, color: { argb: 'FF4D6178' } };

  const i = r.indicadores;
  let n = 4;
  const titulo = (texto: string, columnas: string[]) => {
    h.getRow(n).values = [texto];
    h.getRow(n).font = { bold: true, size: 12, color: { argb: AZUL_MARCA } };
    n += 1;
    h.getRow(n).values = columnas;
    encabezado(h.getRow(n));
    n += 1;
  };
  const fila = (valores: (string | number | null)[], formatos: Record<number, string> = {}) => {
    const f = h.getRow(n);
    f.values = valores;
    for (const [col, fmt] of Object.entries(formatos)) f.getCell(Number(col)).numFmt = fmt;
    n += 1;
  };

  titulo('Indicadores clave', ['Indicador', 'Valor', 'Detalle']);
  fila(
    [
      'Cumplimiento general',
      porcentaje(i.cumplimiento.porcentaje),
      `${i.cumplimiento.cumplen} de ${i.cumplimiento.asignados} cursos obligatorios`,
    ],
    { 2: '0%' },
  );
  fila(['Trabajadores al día', i.trabajadores.al_dia, `de ${i.trabajadores.trabajadores}`]);
  fila(['Con cursos vencidos', i.con_cursos_vencidos, 'requieren acción']);
  fila(['Certificados por vencer', i.vencimientos.por_vencer, 'próximos 30 días']);
  fila(
    [
      'Horas de capacitación',
      i.horas.total,
      i.horas.por_trabajador === null ? '' : `${i.horas.por_trabajador} h por trabajador`,
    ],
    { 2: '0.0' },
  );
  fila(['Nota promedio (0-20)', i.nota_promedio, ''], { 2: '0.0' });
  fila(['Cursos activos', i.cursos_activos.total, `${i.cursos_activos.obligatorios} obligatorios`]);
  fila(['Certificados vigentes', i.certificados_vigentes, 'verificables por QR']);

  n += 1;
  titulo('Cumplimiento por área', [
    'Área',
    'Trabajadores',
    'Cumplimiento',
    'Vencidos',
    'Nota promedio',
  ]);
  for (const a of r.por_area) {
    fila([a.nombre, a.trabajadores, porcentaje(a.porcentaje), a.vencidos, a.nota_promedio], {
      3: '0%',
      5: '0.0',
    });
  }

  n += 1;
  titulo('Ranking de sedes', ['Sede', 'Trabajadores', 'Cumplimiento', 'Vencidos', 'Nota promedio']);
  r.por_sede.forEach((s, k) => {
    fila(
      [
        `${k + 1}. ${s.nombre}`,
        s.trabajadores,
        porcentaje(s.porcentaje),
        s.vencidos,
        s.nota_promedio,
      ],
      { 3: '0%', 5: '0.0' },
    );
  });

  n += 1;
  titulo('Cursos más críticos', [
    'Curso',
    'Inscritos',
    'Completado',
    'Alto riesgo',
    'Nota promedio',
  ]);
  for (const c of r.cursos_criticos) {
    fila(
      [
        c.titulo,
        c.inscritos,
        porcentaje(c.porcentaje),
        c.alto_riesgo ? 'Sí' : 'No',
        c.nota_promedio,
      ],
      { 3: '0%', 5: '0.0' },
    );
  }

  // RN-SEG-15: los cursos que no muestran personas, con sus cantidades.
  if (r.privacidad !== undefined) {
    n += 1;
    titulo(r.privacidad.mensaje, ['Curso', 'Personas', 'Terminaron']);
    for (const c of r.privacidad.cursos) {
      fila([
        c.titulo,
        c.personas.valor ?? c.personas.texto,
        c.terminaron.valor ?? c.terminaron.texto,
      ]);
    }
    if (r.privacidad.familiares !== null) {
      fila(['Familiares que participan', r.privacidad.familiares.texto]);
    }
  }

  // ── Trabajadores ───────────────────────────────────────────────────────────
  const t = libro.addWorksheet(HOJA_TRABAJADORES, {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }],
  });
  t.columns = [11, 30, 24, 20, 20, 11, 11, 10, 11, 14, 12].map((width) => ({ width }));
  t.getRow(1).values = [...COLUMNAS_TRABAJADORES];
  encabezado(t.getRow(1));
  r.trabajadores.forEach((x, k) => {
    const f = t.getRow(k + 2);
    f.values = [
      x.nro_documento,
      x.nombre,
      x.cargo ?? '',
      x.sede ?? '',
      x.area ?? '',
      x.avance.cumplen,
      x.avance.asignados,
      porcentaje(x.avance.porcentaje),
      x.por_vencer,
      x.nota_promedio,
      x.estado.etiqueta,
    ];
    f.getCell(8).numFmt = '0%';
    f.getCell(10).numFmt = '0.0';
    f.getCell(11).font = {
      bold: x.estado.codigo !== 'al_dia',
      color: {
        argb:
          x.estado.codigo === 'sin_detalle'
            ? AZUL_MARCA
            : x.estado.codigo === 'al_dia'
              ? VERDE
              : x.estado.codigo === 'vencido'
                ? ROJO
                : AMBAR,
      },
    };
  });
  t.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(2, r.trabajadores.length + 1), column: COLUMNAS_TRABAJADORES.length },
  };
  libroDeMarca(libro, marca);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

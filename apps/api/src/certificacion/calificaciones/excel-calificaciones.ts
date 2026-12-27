import {
  COLUMNAS_CALIFICACIONES,
  type FilaCalificaciones,
  fechaCorta,
  textoCertificado,
  textoEstado,
} from '@novit/reglas';
import ExcelJS from 'exceljs';
import { libroDeMarca } from '../../marcas/marca-documento.js';

/**
 * Excel de todas las calificaciones (RN-CER-08, CP-CAL-04) con el formato de
 * `plantillas/ejemplo-export-calificaciones.xlsx`: título y datos en las filas 1 a 4, encabezado fijo
 * en la fila 5 con filtros, una fila por trabajador y curso, nota en rojo bajo la nota mínima de la
 * fila (P-107, punto 8) y «Días para vencer» calculado con la fecha de corte de C3, que se puede
 * editar.
 */

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface DatosExcelCalificaciones {
  empresa: string;
  /** Día de corte (DATE a medianoche UTC): hoy en Lima. */
  corte: Date;
  /** Momento de la exportación, para «Exportado el …». */
  exportadoEn: Date;
  notaMinima: number;
  vigenciaMeses: number;
  alertaDias: number;
  /** `aseguradora.clave` (T-172 #625). */
  marca?: string | null;
  filas: readonly FilaCalificaciones[];
}

const FILA_ENCABEZADO = 5;
const ANCHOS = [11, 24, 24, 20, 36, 11, 10, 14, 9, 30, 15, 17, 14, 22];

const ROJO = 'FFB42318';
const VERDE = 'FF0E7A56';
const AZUL_MARCA = 'FF1B3A4B';

/** Fecha y hora de Lima «dd/mm/aaaa hh:mm». */
function fechaHoraLima(instante: Date): string {
  const lima = new Date(instante.getTime() - 5 * 3_600_000);
  const hh = String(lima.getUTCHours()).padStart(2, '0');
  const mm = String(lima.getUTCMinutes()).padStart(2, '0');
  return `${fechaCorta(lima)} ${hh}:${mm}`;
}

const vigenciaTexto = (meses: number): string =>
  meses % 12 === 0 ? `${meses / 12} año${meses === 12 ? '' : 's'}` : `${meses} meses`;

const notaTexto = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export async function generarExcelCalificaciones(d: DatosExcelCalificaciones): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Escuela de Prevención FeSeguros';
  libro.created = d.exportadoEn;
  const hoja = libro.addWorksheet('Calificaciones', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: FILA_ENCABEZADO, topLeftCell: 'C6' }],
  });
  hoja.columns = ANCHOS.map((width) => ({ width }));

  hoja.getCell('A1').value = `Calificaciones · ${d.empresa}`;
  hoja.getCell('A1').font = { bold: true, size: 14, color: { argb: AZUL_MARCA } };
  hoja.getCell('A2').value =
    `Escuela de Prevención FeSeguros · Exportado el ${fechaHoraLima(d.exportadoEn)} · ` +
    `Nota final = evaluación final (escala 0–20, aprueba con ${notaTexto(d.notaMinima)}) · ` +
    `Vigencia del certificado: ${vigenciaTexto(d.vigenciaMeses)}, alerta ${d.alertaDias} días antes`;
  hoja.getCell('A2').font = { size: 10, color: { argb: 'FF4D6178' } };
  hoja.getCell('A3').value = 'Fecha de corte (editable)';
  hoja.getCell('A3').font = { bold: true };
  hoja.getCell('C3').value = d.corte;
  hoja.getCell('C3').numFmt = 'dd/mm/yyyy';
  const trabajadores = new Set(d.filas.map((f) => f.usuario_id)).size;
  const cursos = new Set(d.filas.map((f) => f.curso_id)).size;
  hoja.getCell('A4').value =
    `${d.filas.length.toLocaleString('es-PE')} registros · ${trabajadores} trabajadores · ${cursos} cursos. ` +
    'Usa los filtros del encabezado para ver por sede, curso o estado.';
  hoja.getCell('A4').font = { italic: true, size: 10 };

  const encabezado = hoja.getRow(FILA_ENCABEZADO);
  encabezado.values = [...COLUMNAS_CALIFICACIONES];
  encabezado.height = 32;
  encabezado.eachCell((celda) => {
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL_MARCA } };
    celda.alignment = { vertical: 'middle', wrapText: true };
  });

  d.filas.forEach((f, i) => {
    const n = FILA_ENCABEZADO + 1 + i;
    const fila = hoja.getRow(n);
    fila.values = [
      f.nro_documento,
      f.trabajador,
      f.cargo ?? '',
      f.sede ?? '',
      f.curso,
      f.obligatorio ? 'Sí' : 'No',
      f.avance_pct / 100,
      f.nota_final,
      f.intentos === 0 ? null : f.intentos,
      textoEstado(f),
      f.fecha_evaluacion,
      f.vence_en,
      null,
      textoCertificado(f) || null,
    ];
    fila.getCell(7).numFmt = '0%';
    const nota = fila.getCell(8);
    nota.numFmt = '0.0';
    if (f.nota_final !== null) {
      nota.font = { bold: true, color: { argb: f.nota_final < f.nota_minima ? ROJO : VERDE } };
    }
    fila.getCell(11).numFmt = 'dd/mm/yyyy';
    fila.getCell(12).numFmt = 'dd/mm/yyyy';
    // «Días para vencer» con la fecha de corte de C3; el valor guardado es el de hoy.
    fila.getCell(13).value = {
      formula: `IF(L${n}="","",L${n}-$C$3)`,
      result: f.dias_para_vencer ?? '',
    };
    if (f.estado === 'vencido' || f.estado === 'desaprobado') {
      fila.getCell(10).font = { bold: true, color: { argb: ROJO } };
    } else if (f.estado === 'por_vencer') {
      fila.getCell(10).font = { bold: true, color: { argb: 'FF8A4B06' } };
    } else if (f.estado === 'aprobado') {
      fila.getCell(10).font = { color: { argb: VERDE } };
    }
  });

  const ultima = FILA_ENCABEZADO + Math.max(1, d.filas.length);
  hoja.autoFilter = { from: { row: FILA_ENCABEZADO, column: 1 }, to: { row: ultima, column: 14 } };
  libroDeMarca(libro, d.marca);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

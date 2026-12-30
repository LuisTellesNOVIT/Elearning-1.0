import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { libroDeMarca } from '../../marcas/marca-documento.js';

/**
 * Cotización de inclusiones SCTR en Emifast (RN-ACT-11, RN-INT-14, decisión #33). Queda detrás de
 * esta interfaz hasta que NOVIT entregue la documentación, el contacto técnico y un ambiente de
 * pruebas de Emifast. Mientras tanto, «Enviar a Emifast para cotizar inclusión» genera un Excel con
 * las inclusiones para que la aseguradora lo envíe por su canal habitual (P-120 #219). Con la API,
 * otra implementación llamará a Emifast y la acción quedará igual para la pantalla.
 */
export const COTIZACION_INCLUSIONES = Symbol('COTIZACION_INCLUSIONES');

export interface InclusionParaCotizar {
  ruc: string;
  razon_social: string;
  poliza: string | null;
  tipo_documento: 'dni' | 'ce' | 'pasaporte';
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  cargo: string;
  sede: string;
  /** solicitud_acceso.resuelto_en */
  aprobada_en: Date | null;
}

export interface ResultadoCotizacion {
  /** Excel para descargar mientras no hay API de Emifast. */
  archivo: { nombre: string; tipo: string; contenido: Buffer };
}

export interface CotizacionInclusiones {
  enviar(
    inclusiones: readonly InclusionParaCotizar[],
    ahora: Date,
    /** `aseguradora.clave` (T-178 #634). */
    marca?: string | null,
  ): Promise<ResultadoCotizacion>;
}

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Columnas del Excel (RN-ACT-11, CP-ACT-36, P-149 #295). */
export const COLUMNAS_INCLUSIONES = [
  'RUC',
  'Razón social',
  'Póliza',
  'Tipo de documento',
  'Número de documento',
  'Nombres',
  'Apellido paterno',
  'Apellido materno',
  'Cargo',
  'Sede',
  'Fecha de aprobación',
] as const;

const TIPO_DOCUMENTO = { dni: 'DNI', ce: 'CE', pasaporte: 'Pasaporte' } as const;
const ANCHOS = [14, 32, 20, 12, 14, 22, 18, 18, 22, 20, 16];
const AZUL_MARCA = 'FF1B3A4B';

/** Fecha de Lima «AAAA-MM-DD». */
const diaLima = (instante: Date): string =>
  new Date(instante.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);

/** «dd/mm/aaaa» de Lima. */
const fechaLima = (instante: Date): string => {
  const [a, m, d] = diaLima(instante).split('-');
  return `${d}/${m}/${a}`;
};

/** Excel para enviar a Emifast mientras no hay su API (P-120 #219). */
export async function generarExcelInclusiones(
  inclusiones: readonly InclusionParaCotizar[],
  ahora: Date,
  marca?: string | null,
): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Escuela de Prevención FeSeguros';
  libro.created = ahora;
  const hoja = libro.addWorksheet('Inclusiones SCTR', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  hoja.columns = ANCHOS.map((width) => ({ width }));
  hoja.getCell('A1').value = 'Inclusiones SCTR para cotizar en Emifast';
  hoja.getCell('A1').font = { bold: true, size: 14, color: { argb: AZUL_MARCA } };
  hoja.getCell('A2').value =
    `Escuela de Prevención FeSeguros · Generado el ${fechaLima(ahora)} · ` +
    `${inclusiones.length} trabajador${inclusiones.length === 1 ? '' : 'es'} aprobado${inclusiones.length === 1 ? '' : 's'} por su empresa fuera de la planilla SCTR`;
  hoja.getCell('A2').font = { size: 10, color: { argb: 'FF4D6178' } };
  const encabezado = hoja.getRow(3);
  encabezado.values = [...COLUMNAS_INCLUSIONES];
  encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  encabezado.eachCell((celda) => {
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL_MARCA } };
  });
  hoja.autoFilter = { from: 'A3', to: `${String.fromCharCode(64 + COLUMNAS_INCLUSIONES.length)}3` };
  for (const i of inclusiones) {
    hoja.addRow([
      i.ruc,
      i.razon_social,
      i.poliza ?? '',
      TIPO_DOCUMENTO[i.tipo_documento],
      i.nro_documento,
      i.nombres,
      i.apellido_paterno,
      i.apellido_materno ?? '',
      i.cargo,
      i.sede,
      i.aprobada_en === null ? '' : fechaLima(i.aprobada_en),
    ]);
  }
  // Documentos y RUC como texto: conservan los ceros a la izquierda.
  hoja.getColumn(1).numFmt = '@';
  hoja.getColumn(5).numFmt = '@';
  libroDeMarca(libro, marca);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Implementación mientras no hay API de Emifast (P-120 #219): el Excel. */
@Injectable()
export class CotizacionPorExcel implements CotizacionInclusiones {
  async enviar(
    inclusiones: readonly InclusionParaCotizar[],
    ahora: Date,
    marca?: string | null,
  ): Promise<ResultadoCotizacion> {
    return {
      archivo: {
        nombre: `inclusiones-emifast-${diaLima(ahora)}.xlsx`,
        tipo: TIPO_XLSX,
        contenido: await generarExcelInclusiones(inclusiones, ahora, marca),
      },
    };
  }
}

import {
  CAMPOS_FILA_BANCO,
  COLUMNAS_PLANTILLA_BANCO,
  type FilaBanco,
  HOJAS_PLANTILLA_BANCO,
  LIMITES_BANCO,
  MENSAJES_BANCO,
} from '@novit/reglas';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { PLANTILLA_BANCO_BASE64 } from './plantilla-banco-oficial.js';

/** Nombre con el que se descarga la plantilla (CP-BAN-04). */
export const NOMBRE_PLANTILLA_BANCO = 'plantilla-banco-preguntas.xlsx';

export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** La plantilla oficial de la especificación, tal cual (RN-BAN-08). */
export function plantillaOficial(): Buffer {
  return Buffer.from(PLANTILLA_BANCO_BASE64, 'base64');
}

export interface FilaLeida extends FilaBanco {
  /** Número de fila en la hoja Preguntas (la 2 es la primera de datos). */
  fila: number;
}

export type LecturaPlantillaBanco =
  | { ok: true; filas: FilaLeida[] }
  | { ok: false; motivo: 'no_es_plantilla' | 'sin_filas' | 'demasiadas_filas'; mensaje: string };

const normalizarTitulo = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

function textoCelda(celda: ExcelJS.Cell): string {
  // `text` es lo que muestra Excel: números, fórmulas, enlaces y texto enriquecido como texto.
  return celda.value === null || celda.value === undefined ? '' : celda.text.trim();
}

/**
 * exceljs falla al leer los comentarios de la plantilla oficial (la generó otra herramienta y los
 * guarda en `xl/comments/comment1.xml` con rutas absolutas). Para leer los datos no hacen falta: se
 * quitan las relaciones de comentarios y dibujos de cada hoja antes de abrir el libro.
 */
async function sinComentarios(contenido: Uint8Array): Promise<Buffer> {
  const zip = await JSZip.loadAsync(contenido);
  const relaciones = Object.keys(zip.files).filter((n) =>
    /^xl\/worksheets\/_rels\/[^/]+\.rels$/.test(n),
  );
  for (const nombre of relaciones) {
    const archivo = zip.file(nombre);
    if (archivo === null) continue;
    const xml = await archivo.async('string');
    zip.file(nombre, xml.replace(/<Relationship\b[^>]*\/(?:comments|vmlDrawing)"[^>]*\/>/g, ''));
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** Abre un .xlsx; `null` si no se puede leer. */
export async function abrirLibro(contenido: Uint8Array): Promise<ExcelJS.Workbook | null> {
  try {
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load((await sinComentarios(contenido)) as unknown as ArrayBuffer);
    return libro;
  } catch {
    return null;
  }
}

/**
 * RN-BAN-08: lee la hoja Preguntas de la plantilla oficial (hojas Instrucciones, Preguntas y
 * Ejemplo; encabezados exactos A–I). La hoja Ejemplo no se importa (CP-BAN-09). Las filas vacías
 * se saltan y las columnas a la derecha de la I se ignoran (p. ej. «Error» del Excel de errores).
 */
export async function leerPlantillaBanco(contenido: Uint8Array): Promise<LecturaPlantillaBanco> {
  const noEsPlantilla = {
    ok: false,
    motivo: 'no_es_plantilla',
    mensaje: MENSAJES_BANCO.noEsPlantilla,
  } as const;
  const libro = await abrirLibro(contenido);
  if (libro === null) return noEsPlantilla;
  const nombres = libro.worksheets.map((h) => h.name);
  if (!Object.values(HOJAS_PLANTILLA_BANCO).every((h) => nombres.includes(h))) return noEsPlantilla;
  const hoja = libro.getWorksheet(HOJAS_PLANTILLA_BANCO.preguntas);
  if (hoja === undefined) return noEsPlantilla;
  const titulos = COLUMNAS_PLANTILLA_BANCO.map((_, i) =>
    normalizarTitulo(textoCelda(hoja.getCell(1, i + 1))),
  );
  if (!COLUMNAS_PLANTILLA_BANCO.every((c, i) => normalizarTitulo(c) === titulos[i])) {
    return noEsPlantilla;
  }
  const filas: FilaLeida[] = [];
  for (let n = 2; n <= hoja.rowCount; n += 1) {
    const fila = hoja.getRow(n);
    const valores = CAMPOS_FILA_BANCO.map((_, i) => textoCelda(fila.getCell(i + 1)));
    if (valores.every((v) => v === '')) continue;
    if (filas.length >= LIMITES_BANCO.filasMaximas) {
      return {
        ok: false,
        motivo: 'demasiadas_filas',
        mensaje: MENSAJES_BANCO.demasiadasFilas,
      };
    }
    const registro = { fila: n } as FilaLeida;
    CAMPOS_FILA_BANCO.forEach((campo, i) => {
      registro[campo] = valores[i] ?? '';
    });
    filas.push(registro);
  }
  if (filas.length === 0)
    return { ok: false, motivo: 'sin_filas', mensaje: MENSAJES_BANCO.sinFilas };
  return { ok: true, filas };
}

/**
 * RN-BAN-11: Excel con las filas con error y la columna «Error» (J), sobre la plantilla oficial
 * para que se corrija y se vuelva a subir.
 */
export async function generarExcelErrores(
  filas: readonly { datos: FilaBanco; error: string }[],
): Promise<Buffer> {
  const libro = await abrirLibro(plantillaOficial());
  if (libro === null) throw new Error('No se pudo abrir la plantilla oficial del banco.');
  const hoja = libro.getWorksheet(HOJAS_PLANTILLA_BANCO.preguntas);
  if (hoja === undefined) throw new Error('La plantilla oficial no tiene la hoja Preguntas.');
  const columnaError = COLUMNAS_PLANTILLA_BANCO.length + 1;
  const titulo = hoja.getCell(1, columnaError);
  titulo.value = 'Error';
  titulo.font = { bold: true };
  hoja.getColumn(columnaError).width = 70;
  filas.forEach((f, i) => {
    const fila = hoja.getRow(i + 2);
    CAMPOS_FILA_BANCO.forEach((campo, c) => {
      fila.getCell(c + 1).value = f.datos[campo];
    });
    fila.getCell(columnaError).value = f.error;
  });
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Libro con estas filas en la hoja Preguntas (pruebas). Columnas A–I en el orden de la plantilla. */
export async function libroConFilas(filas: readonly (readonly string[])[]): Promise<Buffer> {
  const libro = await abrirLibro(plantillaOficial());
  if (libro === null) throw new Error('No se pudo abrir la plantilla oficial del banco.');
  const hoja = libro.getWorksheet(HOJAS_PLANTILLA_BANCO.preguntas);
  if (hoja === undefined) throw new Error('La plantilla oficial no tiene la hoja Preguntas.');
  filas.forEach((valores, i) => {
    const fila = hoja.getRow(i + 2);
    valores.forEach((v, c) => {
      fila.getCell(c + 1).value = v;
    });
  });
  return Buffer.from(await libro.xlsx.writeBuffer());
}

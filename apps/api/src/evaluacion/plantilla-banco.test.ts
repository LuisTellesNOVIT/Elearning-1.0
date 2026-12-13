import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { COLUMNAS_PLANTILLA_BANCO } from '@novit/reglas';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { SHA256_PLANTILLA_BANCO } from './plantilla-banco-oficial.js';
import {
  abrirLibro,
  generarExcelErrores,
  leerPlantillaBanco,
  libroConFilas,
  plantillaOficial,
} from './plantilla-banco.js';

const OFICIAL = resolve(
  import.meta.dirname,
  '../../../../docs/especificacion/plantillas/plantilla-banco-preguntas.xlsx',
);

const fila = (enunciado: string): string[] => [
  'Opción única',
  'Fácil',
  enunciado,
  'Solo cuando se cae',
  'Antes de cada uso',
  'Una vez al mes',
  '',
  'B',
  '',
];

describe('Plantilla oficial del banco (RN-BAN-08)', () => {
  it('la API sirve byte a byte la plantilla de la especificación', () => {
    const archivo = readFileSync(OFICIAL);
    expect(plantillaOficial().equals(archivo)).toBe(true);
    expect(createHash('sha256').update(archivo).digest('hex')).toBe(SHA256_PLANTILLA_BANCO);
  });

  it('CP-BAN-04: hojas Instrucciones, Preguntas (A–I con listas desplegables) y Ejemplo', async () => {
    const libro = await abrirLibro(plantillaOficial());
    expect(libro?.worksheets.map((h) => h.name)).toEqual(['Instrucciones', 'Preguntas', 'Ejemplo']);
    const hoja = libro?.getWorksheet('Preguntas');
    expect(COLUMNAS_PLANTILLA_BANCO.map((_, i) => hoja?.getCell(1, i + 1).text)).toEqual([
      ...COLUMNAS_PLANTILLA_BANCO,
    ]);
    const validaciones = (
      hoja as unknown as { dataValidations: { model: Record<string, ExcelJS.DataValidation> } }
    ).dataValidations.model;
    expect(validaciones.A2?.formulae).toEqual(['"Opción única,Opción múltiple,Verdadero/Falso"']);
    expect(validaciones.B2?.formulae).toEqual(['"Fácil,Media,Difícil"']);
  });

  it('la plantilla vacía no tiene filas para importar', async () => {
    expect(await leerPlantillaBanco(plantillaOficial())).toEqual({
      ok: false,
      motivo: 'sin_filas',
      mensaje: 'La hoja Preguntas no tiene filas para importar.',
    });
  });

  it('CP-BAN-09: con la hoja Ejemplo intacta y 2 filas en Preguntas se leen 2 filas, no 5', async () => {
    const r = await leerPlantillaBanco(
      await libroConFilas([fila('Pregunta uno de prueba'), fila('Pregunta dos de prueba')]),
    );
    expect(r.ok && r.filas.map((f) => [f.fila, f.enunciado])).toEqual([
      [2, 'Pregunta uno de prueba'],
      [3, 'Pregunta dos de prueba'],
    ]);
  });

  it('CP-BAN-07: un Excel cualquiera o un archivo que no es Excel no es la plantilla', async () => {
    const libro = new ExcelJS.Workbook();
    libro.addWorksheet('Hoja1').addRow(['Nombre', 'DNI']);
    const cualquiera = Buffer.from(await libro.xlsx.writeBuffer());
    const noEs = {
      ok: false,
      motivo: 'no_es_plantilla',
      mensaje: 'El archivo no usa la plantilla oficial. Descárgala de nuevo.',
    };
    expect(await leerPlantillaBanco(cualquiera)).toEqual(noEs);
    expect(await leerPlantillaBanco(Buffer.from('no soy un xlsx'))).toEqual(noEs);
    // Encabezados cambiados.
    const otra = await abrirLibro(await libroConFilas([fila('Pregunta uno de prueba')]));
    const hoja = otra?.getWorksheet('Preguntas');
    if (otra === null || hoja === undefined) throw new Error('No se abrió la plantilla.');
    hoja.getCell('H1').value = 'Correcta';
    const cambiada = Buffer.from(await otra.xlsx.writeBuffer());
    expect(await leerPlantillaBanco(cambiada)).toEqual(noEs);
  });

  it('RN-BAN-08: más de 500 filas se rechaza', async () => {
    const filas = Array.from({ length: 501 }, (_, i) => fila(`Pregunta número ${i + 1} de prueba`));
    expect(await leerPlantillaBanco(await libroConFilas(filas))).toMatchObject({
      ok: false,
      motivo: 'demasiadas_filas',
      mensaje: 'La plantilla admite hasta 500 preguntas por archivo.',
    });
  });

  it('RN-BAN-11: el Excel de errores trae las filas y la columna «Error», y se puede volver a subir', async () => {
    const datos = {
      tipo: 'Opción única',
      dificultad: 'Fácil',
      enunciado: '¿Qué EPP protege la cabeza?',
      alternativa_a: 'Casco',
      alternativa_b: 'Guantes',
      alternativa_c: 'Botas',
      alternativa_d: '',
      respuesta_correcta: '',
      retroalimentacion: '',
    };
    const excel = await generarExcelErrores([
      { datos, error: 'falta la respuesta correcta (columna H)' },
      { datos: { ...datos, tipo: 'Abierta' }, error: 'el tipo no está en la lista (columna A)' },
    ]);
    const libro = await abrirLibro(excel);
    const hoja = libro?.getWorksheet('Preguntas');
    expect(hoja?.getCell('J1').text).toBe('Error');
    expect(hoja?.getCell('J2').text).toBe('falta la respuesta correcta (columna H)');
    expect(hoja?.getCell('A3').text).toBe('Abierta');
    const releida = await leerPlantillaBanco(excel);
    expect(releida.ok && releida.filas).toHaveLength(2);
  });
});

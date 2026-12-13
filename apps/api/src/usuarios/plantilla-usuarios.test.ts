import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  COLUMNAS,
  generarLibroUsuarios,
  HOJAS,
  leerPlantilla,
  MAXIMO_FILAS,
  MENSAJE_DEMASIADAS_FILAS,
  MENSAJE_NO_ES_PLANTILLA,
  MENSAJE_SIN_FILAS,
} from './plantilla-usuarios.js';

// La web publica la plantilla en /plantillas/plantilla-usuarios.xlsx.
const PUBLICADA = fileURLToPath(
  new URL('../../../web/public/plantillas/plantilla-usuarios.xlsx', import.meta.url),
);

const fila = (dni: string) => [
  'DNI',
  dni,
  'Carlos',
  'Ramos',
  'Quispe',
  '987001001',
  '',
  'Planta Lima',
  '',
  'Soldador',
  'Sí',
];

describe('RN-USR-07 · plantilla de importación de usuarios (decisión #11)', () => {
  it('RN-USR-07 la plantilla publicada en la web tiene las hojas y columnas oficiales', async () => {
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(new Uint8Array(await readFile(PUBLICADA)).buffer);
    expect(libro.worksheets.map((h) => h.name)).toEqual([
      HOJAS.instrucciones,
      HOJAS.usuarios,
      HOJAS.ejemplo,
    ]);
    const encabezados = (libro.getWorksheet(HOJAS.usuarios)?.getRow(1).values ?? []) as unknown[];
    expect(encabezados.slice(1)).toEqual([...COLUMNAS]);
    expect(await leerPlantilla(await readFile(PUBLICADA))).toEqual({
      ok: false,
      mensaje: MENSAJE_SIN_FILAS,
    });
  });

  it('RN-USR-07 lee las filas con número de fila de Excel y descarta las vacías', async () => {
    const lectura = await leerPlantilla(
      await generarLibroUsuarios([fila('41671946'), Array<string>(11).fill(''), fila('45392423')]),
    );
    expect(lectura.ok).toBe(true);
    if (!lectura.ok) return;
    expect(lectura.filas.map((f) => [f.fila, f.nro_documento])).toEqual([
      [2, '41671946'],
      [4, '45392423'],
    ]);
    expect(lectura.filas[0]).toMatchObject({ sede: 'Planta Lima', puesto: 'Soldador' });
  });

  it('RN-USR-07 rechaza otro libro y más de 5,000 filas', async () => {
    const otro = new ExcelJS.Workbook();
    otro.addWorksheet('Hoja1').addRow(['DNI']);
    expect(await leerPlantilla(Buffer.from(await otro.xlsx.writeBuffer()))).toEqual({
      ok: false,
      mensaje: MENSAJE_NO_ES_PLANTILLA,
    });
    expect(await leerPlantilla(Buffer.from('no es un xlsx'))).toEqual({
      ok: false,
      mensaje: MENSAJE_NO_ES_PLANTILLA,
    });
    const muchas = Array.from({ length: MAXIMO_FILAS + 1 }, (_, i) => fila(String(10_000_000 + i)));
    expect(await leerPlantilla(await generarLibroUsuarios(muchas))).toEqual({
      ok: false,
      mensaje: MENSAJE_DEMASIADAS_FILAS,
    });
  });
});

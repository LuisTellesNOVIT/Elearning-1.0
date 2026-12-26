import ExcelJS from 'exceljs';

/**
 * Plantilla oficial de importación de usuarios (RN-USR-07, decisión #11): solo .xlsx, con las hojas
 * Instrucciones, Usuarios y Ejemplo (como la del banco de preguntas). La hoja Ejemplo no se importa.
 */
export const HOJAS = {
  instrucciones: 'Instrucciones',
  usuarios: 'Usuarios',
  ejemplo: 'Ejemplo',
} as const;

export const COLUMNAS = [
  'Tipo de documento',
  'Número de documento',
  'Nombres',
  'Apellido paterno',
  'Apellido materno',
  'Celular',
  'Correo',
  'Sede',
  'Área',
  'Puesto',
  'Acepta WhatsApp',
] as const;

/** RN-USR-07: hasta 5,000 filas por archivo. */
export const MAXIMO_FILAS = 5000;

export interface FilaPlantilla {
  /** Número de fila en la hoja (la 2 es la primera de datos). */
  fila: number;
  tipo_documento: string;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  celular: string;
  correo: string;
  sede: string;
  area: string;
  puesto: string;
  acepta_whatsapp: string;
}

const CLAVES: (keyof Omit<FilaPlantilla, 'fila'>)[] = [
  'tipo_documento',
  'nro_documento',
  'nombres',
  'apellido_paterno',
  'apellido_materno',
  'celular',
  'correo',
  'sede',
  'area',
  'puesto',
  'acepta_whatsapp',
];

/** Mensajes del archivo completo; la especificación no los fija (pregunta funcional de HU-A02, #60). */
export const MENSAJE_NO_ES_PLANTILLA =
  'El archivo no usa la plantilla oficial. Descárgala y vuelve a intentarlo.';
export const MENSAJE_DEMASIADAS_FILAS = 'La plantilla admite hasta 5,000 filas por archivo.';
export const MENSAJE_SIN_FILAS = 'La hoja Usuarios no tiene filas para importar.';

const INSTRUCCIONES = [
  'Plantilla de importación de usuarios · Escuela de Prevención',
  '',
  '1. Completa una fila por trabajador en la hoja «Usuarios». La hoja «Ejemplo» no se importa.',
  '2. Tipo de documento: DNI, CE o Pasaporte. DNI de 8 dígitos; CE de 9 a 12 y pasaporte de 6 a 12 letras o números.',
  '3. Nombres y apellidos: solo letras, espacios, apóstrofe y guion. El apellido materno es opcional.',
  '4. Correo: opcional para puestos de nivel operativo y obligatorio para supervisión, jefatura y gerencia.',
  '5. Celular: 9 dígitos que empiezan con 9. Es obligatorio si no hay correo.',
  '6. Sede y puesto son obligatorios y deben existir en la empresa; el área es opcional.',
  '7. Acepta WhatsApp: Sí o No (vacío = No).',
  '8. Todos entran con el rol trabajador. Máximo 5,000 filas por archivo.',
  '9. Las filas con error no se importan: descárgalas en el Excel de errores, corrígelas y vuelve a subirlas.',
];

const EJEMPLO: string[][] = [
  [
    'DNI',
    '41671945',
    'Carlos',
    'Ramos',
    'Quispe',
    '987001001',
    '',
    'Planta Lima',
    'Operaciones',
    'Soldador',
    'Sí',
  ],
  [
    'DNI',
    '45392423',
    'María',
    'Fuentes',
    'Huamán',
    '',
    'maria.fuentes@andina.pe',
    'Planta Lima',
    '',
    'Jefa de planta',
    'No',
  ],
];

function hojaDeDatos(
  libro: ExcelJS.Workbook,
  nombre: string,
  filas: string[][],
): ExcelJS.Worksheet {
  const hoja = libro.addWorksheet(nombre);
  hoja.addRow([...COLUMNAS]);
  hoja.getRow(1).font = { bold: true };
  COLUMNAS.forEach((titulo, i) => {
    const columna = hoja.getColumn(i + 1);
    columna.width = Math.max(14, titulo.length + 4);
    // Texto: el DNI y el celular no pierden ceros ni se vuelven números.
    columna.numFmt = '@';
  });
  for (const f of filas) hoja.addRow(f);
  return hoja;
}

interface RangoValidaciones {
  add(rango: string, validacion: ExcelJS.DataValidation): void;
}

/** Genera la plantilla oficial vacía (con la hoja Ejemplo llena). */
export async function generarPlantilla(): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'NOVIT Learning';
  const instrucciones = libro.addWorksheet(HOJAS.instrucciones);
  instrucciones.getColumn(1).width = 110;
  for (const linea of INSTRUCCIONES) instrucciones.addRow([linea]);
  instrucciones.getRow(1).font = { bold: true, size: 13 };
  const usuarios = hojaDeDatos(libro, HOJAS.usuarios, []);
  // Listas desplegables de tipo de documento y de WhatsApp, por rango (la API de exceljs no lo tipa).
  const validaciones = (usuarios as unknown as { dataValidations: RangoValidaciones })
    .dataValidations;
  validaciones.add(`A2:A${MAXIMO_FILAS + 1}`, {
    type: 'list',
    allowBlank: true,
    formulae: ['"DNI,CE,Pasaporte"'],
  });
  validaciones.add(`K2:K${MAXIMO_FILAS + 1}`, {
    type: 'list',
    allowBlank: true,
    formulae: ['"Sí,No"'],
  });
  hojaDeDatos(libro, HOJAS.ejemplo, EJEMPLO);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Genera un .xlsx con la hoja Usuarios llena (pruebas y Excel de errores). */
export async function generarLibroUsuarios(
  filas: string[][],
  extra: { titulos: string[]; valores: string[][] } | null = null,
): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet(HOJAS.instrucciones).addRow([INSTRUCCIONES[0] ?? '']);
  const hoja = hojaDeDatos(libro, HOJAS.usuarios, filas);
  if (extra !== null) {
    extra.titulos.forEach((titulo, i) => {
      const celda = hoja.getCell(1, COLUMNAS.length + i + 1);
      celda.value = titulo;
      celda.font = { bold: true };
      hoja.getColumn(COLUMNAS.length + i + 1).width = i === extra.titulos.length - 1 ? 80 : 10;
    });
    extra.valores.forEach((valores, fila) => {
      valores.forEach((v, i) => {
        hoja.getCell(fila + 2, COLUMNAS.length + i + 1).value = v;
      });
    });
  }
  hojaDeDatos(libro, HOJAS.ejemplo, EJEMPLO);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

export const normalizarTitulo = (t: string): string =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\*/g, '').trim().toLowerCase();

export function textoCelda(celda: ExcelJS.Cell): string {
  // `text` es lo que muestra Excel: números, fórmulas, enlaces y texto enriquecido como texto.
  return celda.value === null || celda.value === undefined ? '' : celda.text.trim();
}

export type LecturaPlantilla =
  { ok: true; filas: FilaPlantilla[] } | { ok: false; mensaje: string };

/**
 * Lee la hoja Usuarios. Rechaza el archivo completo si no es .xlsx, no trae las tres hojas o los
 * títulos no son los de la plantilla, si no tiene filas o si pasa de 5,000 (RN-USR-07).
 */
export async function leerPlantilla(contenido: Uint8Array): Promise<LecturaPlantilla> {
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(Buffer.from(contenido) as unknown as ArrayBuffer);
  } catch {
    return { ok: false, mensaje: MENSAJE_NO_ES_PLANTILLA };
  }
  const nombres = libro.worksheets.map((h) => h.name);
  if (!Object.values(HOJAS).every((h) => nombres.includes(h))) {
    return { ok: false, mensaje: MENSAJE_NO_ES_PLANTILLA };
  }
  const hoja = libro.getWorksheet(HOJAS.usuarios);
  if (hoja === undefined) return { ok: false, mensaje: MENSAJE_NO_ES_PLANTILLA };
  const titulos = COLUMNAS.map((_, i) => normalizarTitulo(textoCelda(hoja.getCell(1, i + 1))));
  if (!COLUMNAS.every((c, i) => normalizarTitulo(c) === titulos[i])) {
    return { ok: false, mensaje: MENSAJE_NO_ES_PLANTILLA };
  }
  const filas: FilaPlantilla[] = [];
  for (let n = 2; n <= hoja.rowCount; n += 1) {
    const fila = hoja.getRow(n);
    const valores = CLAVES.map((_, i) => textoCelda(fila.getCell(i + 1)));
    if (valores.every((v) => v === '')) continue;
    if (filas.length >= MAXIMO_FILAS) return { ok: false, mensaje: MENSAJE_DEMASIADAS_FILAS };
    const registro = { fila: n } as FilaPlantilla;
    CLAVES.forEach((clave, i) => {
      registro[clave] = valores[i] ?? '';
    });
    filas.push(registro);
  }
  if (filas.length === 0) return { ok: false, mensaje: MENSAJE_SIN_FILAS };
  return { ok: true, filas };
}

/** Valores de la fila en el orden de la plantilla (para el Excel de errores). */
export function valoresDeFila(f: FilaPlantilla): string[] {
  return CLAVES.map((c) => f[c]);
}

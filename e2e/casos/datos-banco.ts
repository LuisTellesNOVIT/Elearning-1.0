import { randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type ExcelJS from 'exceljs';
import type JSZip from 'jszip';
import { bd } from './datos.js';

/**
 * Datos de los casos CP-BAN de HU-A04 (#68): cursos con su banco y su evaluación, y archivos de la
 * plantilla oficial del banco. Se escribe como dueño de las tablas (sin RLS), igual que la semilla.
 */

/** Plantilla oficial del banco (docs/especificacion/plantillas, decisión #159). */
export const PLANTILLA_BANCO = resolve(
  import.meta.dirname,
  '../../docs/especificacion/plantillas/plantilla-banco-preguntas.xlsx',
);

export type Tipo = 'unica' | 'multiple' | 'verdadero_falso';

export interface CursoConBanco {
  curso: string;
  banco: string;
  titulo: string;
  preguntas: string[];
}

const LETRAS_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const codigoUnico = (): string =>
  Array.from({ length: 6 }, () => LETRAS_CODIGO[randomInt(0, LETRAS_CODIGO.length)]).join('');

/** Curso propio de la empresa (o del catálogo general si es nula) con su banco y, si hay sorteo, su evaluación. */
export async function crearCursoConBanco(d: {
  empresa: string | null;
  titulo: string;
  sorteo?: number;
  preguntas?: readonly { enunciado: string; tipo?: Tipo }[];
}): Promise<CursoConBanco> {
  const categoria = await bd().categoria.upsert({
    where: { nombre: 'Seguridad' },
    create: { nombre: 'Seguridad', orden: 1 },
    update: {},
    select: { id: true },
  });
  const curso = await bd().curso.create({
    data: {
      empresa_id: d.empresa,
      categoria_id: categoria.id,
      codigo: codigoUnico(),
      titulo: d.empresa === null ? `${d.titulo} ${randomUUID().slice(0, 6)}` : d.titulo,
      descripcion: 'Curso de prueba de la Escuela de Prevención.',
      portada_url: '/muestra/cursos/loto.jpg',
      duracion_min: 60,
      nivel: 'basico',
      obligatorio: true,
      alto_riesgo: true,
      estado: 'borrador',
    },
    select: { id: true, titulo: true },
  });
  const banco = await bd().bancoPreguntas.create({
    data: { empresa_id: d.empresa, curso_id: curso.id, nombre: d.titulo },
    select: { id: true },
  });
  if (d.sorteo !== undefined) {
    await bd().evaluacion.create({
      data: {
        curso_id: curso.id,
        banco_id: banco.id,
        cantidad_sorteo: d.sorteo,
        mostrar_respuestas: true,
      },
    });
  }
  const preguntas: string[] = [];
  for (const p of d.preguntas ?? []) preguntas.push(await crearPregunta(banco.id, p));
  return { curso: curso.id, banco: banco.id, titulo: curso.titulo, preguntas };
}

export async function crearPregunta(
  bancoId: string,
  p: { enunciado: string; tipo?: Tipo },
): Promise<string> {
  const tipo = p.tipo ?? 'unica';
  const alternativas =
    tipo === 'verdadero_falso'
      ? [
          { letra: 'A', texto: 'Verdadero', es_correcta: true },
          { letra: 'B', texto: 'Falso', es_correcta: false },
        ]
      : [
          { letra: 'A', texto: 'Bloquear y etiquetar', es_correcta: true },
          { letra: 'B', texto: 'Avisar al supervisor', es_correcta: tipo === 'multiple' },
          { letra: 'C', texto: 'Seguir trabajando', es_correcta: false },
        ];
  const creada = await bd().pregunta.create({
    data: {
      banco_id: bancoId,
      tipo,
      dificultad: 'media',
      enunciado: p.enunciado,
      retroalimentacion: 'El bloqueo protege a quien interviene el equipo.',
      origen: 'manual',
      alternativas: { create: alternativas },
    },
    select: { id: true },
  });
  return creada.id;
}

export const preguntasNumeradas = (n: number, prefijo: string) =>
  Array.from({ length: n }, (_, i) => ({ enunciado: `${prefijo} número ${i + 1}` }));

// exceljs y jszip se cargan al usarse (ver `excel()` en datos.ts: el cargador ESM de los pasos).
const requerir = createRequire(import.meta.url);
const excel = (): typeof ExcelJS => requerir('exceljs') as typeof ExcelJS;
const zip = (): typeof JSZip => requerir('jszip') as typeof JSZip;

/**
 * exceljs no abre los comentarios de la plantilla oficial (rutas absolutas en sus relaciones);
 * se quitan esas relaciones antes de leerla, igual que hace la API (plantilla-banco.ts).
 */
async function sinComentarios(contenido: Uint8Array): Promise<Buffer> {
  const archivo = await zip().loadAsync(contenido);
  for (const nombre of Object.keys(archivo.files)) {
    if (!/^xl\/worksheets\/_rels\/[^/]+\.rels$/.test(nombre)) continue;
    const xml = await archivo.file(nombre)?.async('string');
    if (xml === undefined) continue;
    archivo.file(
      nombre,
      xml.replace(/<Relationship\b[^>]*\/(?:comments|vmlDrawing)"[^>]*\/>/g, ''),
    );
  }
  return archivo.generateAsync({ type: 'nodebuffer' });
}

export async function abrirLibro(contenido: Uint8Array): Promise<ExcelJS.Workbook> {
  const libro = new (excel().Workbook)();
  await libro.xlsx.load((await sinComentarios(contenido)) as unknown as ArrayBuffer);
  return libro;
}

/** Plantilla oficial del banco con estas filas en la hoja Preguntas (desde la fila 2). */
export async function plantillaBancoConFilas(
  filas: readonly (readonly string[])[],
): Promise<Buffer> {
  const libro = await abrirLibro(await readFile(PLANTILLA_BANCO));
  const hoja = libro.getWorksheet('Preguntas');
  if (hoja === undefined) throw new Error('La plantilla no tiene la hoja Preguntas.');
  filas.forEach((valores, i) => {
    const fila = hoja.getRow(i + 2);
    valores.forEach((v, c) => {
      fila.getCell(c + 1).value = v;
    });
  });
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Un Excel que no es la plantilla (CP-BAN-07). */
export async function excelCualquiera(): Promise<Buffer> {
  const libro = new (excel().Workbook)();
  libro.addWorksheet('Hoja1').addRow(['Pregunta', 'Respuesta']);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Fila de la plantilla: opción única, fácil, 3 alternativas y respuesta B. */
export function filaBanco(
  enunciado: string,
  cambios: { tipo?: string; respuesta?: string } = {},
): string[] {
  return [
    cambios.tipo ?? 'Opción única',
    'Fácil',
    enunciado,
    'Solo cuando se cae',
    'Antes de cada uso',
    'Una vez al mes',
    '',
    cambios.respuesta ?? 'B',
    'El EPP se inspecciona antes de cada uso.',
  ];
}

/**
 * 6 filas de CP-BAN-05: 3 válidas, 1 repetida («¿Qué significa LOTO?» ya está en el banco), la
 * fila 5 sin respuesta correcta y la fila 7 con el tipo «Abierta».
 */
export const SEIS_FILAS: readonly string[][] = [
  filaBanco('¿Cuándo se inspecciona el casco?'),
  filaBanco('¿Cuándo se inspeccionan los lentes?'),
  filaBanco('¿Qué significa LOTO?'),
  filaBanco('¿Cuándo se inspeccionan los guantes?', { respuesta: '' }),
  filaBanco('¿Cuándo se inspeccionan las botas?'),
  filaBanco('¿Cuándo se inspecciona el arnés?', { tipo: 'Abierta' }),
];

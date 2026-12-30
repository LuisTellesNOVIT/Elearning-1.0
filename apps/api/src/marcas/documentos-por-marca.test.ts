import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { armarMuestraCorreo, CATALOGO_CORREOS } from '@novit/reglas';
import ExcelJS from 'exceljs';
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { pdfListaAsistencia } from '../activacion/charlas/pdf-lista-asistencia.js';
import { generarExcelCalificaciones } from '../certificacion/calificaciones/excel-calificaciones.js';
import { componerPdfCertificado } from '../certificacion/certificados/pdf-certificado.js';
import type { ResultadosRespuesta } from '../encuestas/encuestas.dto.js';
import { generarPdfInformeEncuesta } from '../encuestas/pdf-informe-encuesta.js';
import { generarExcelReporteAvance } from '../reportes/excel-reporte-avance.js';
import { generarPdfReporteAvance } from '../reportes/pdf-reporte-avance.js';
import type { ReporteAvanceRespuesta } from '../reportes/reporte-avance.dto.js';

// T-172 (#625), RN-ORG-07: criterio de aceptación de NOVIT. Cada documento y correo lleva solo su marca, en
// lo que se lee, los metadatos, los colores y el logo. Se revisa el archivo terminado, no el código.

vi.setConfig({ testTimeout: 120_000 });

interface Leido {
  /** Textos y metadatos. */
  texto: string;
  /** `#RRGGBB` usados. */
  colores: Set<string>;
  /** `ancho×alto` de las imágenes. */
  imagenes: string[];
}

const MARCA = {
  feseguros: {
    empresa: 'Empresa Andina S.A.C.',
    propio: /FeSeguros/,
    ajeno: /Grandia|SANNA|Escuela de Salud|afiliad|\bSN-/i,
    color: '#287DA1',
    coloresAjenos: ['#2A7B40', '#216534', '#35AD55', '#002D72', '#C6007E'],
    logoVectorial: false,
    prefijo: 'FS',
  },
  // T-178 (#634): comparte cursos y palabras con FeSeguros, nunca su nombre, su logo ni sus colores.
  grandia: {
    empresa: 'Constructora Horizonte Norte Demo S.A.C.',
    propio: /Grandia/,
    ajeno: /FeSeguros|SANNA|Escuela de Salud|afiliad|\b(FS|SN)-/i,
    color: '#002D72',
    coloresAjenos: ['#287DA1', '#0B2A3A', '#1F6283', '#1B3A4B', '#2A7B40', '#35AD55'],
    logoVectorial: false,
    prefijo: 'GR',
  },
  sanna: {
    empresa: 'Plan SANNA Base',
    propio: /SANNA/,
    ajeno: /Grandia|FeSeguros|Prevenci[oó]n|trabajador|SCTR|SUNAFIL|29783|\bFS-/i,
    color: '#2A7B40',
    coloresAjenos: ['#287DA1', '#0B2A3A', '#1F6283', '#1B3A4B'],
    logoVectorial: true,
    prefijo: 'SN',
  },
} as const;
type Clave = keyof typeof MARCA;

const aHex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

async function leerPdf(bytes: Uint8Array): Promise<Leido> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  let texto = JSON.stringify((await doc.getMetadata()).info);
  for (let n = 1; n <= doc.numPages; n += 1) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    texto += `\n${items.map((i) => ('str' in i ? i.str : '')).join(' ')}`;
  }
  const colores = new Set<string>();
  const imagenes: string[] = [];
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  for (const [, objeto] of pdf.context.enumerateIndirectObjects()) {
    if (!(objeto instanceof PDFRawStream)) continue;
    const tipo = objeto.dict.get(PDFName.of('Subtype'))?.toString();
    if (tipo === '/Image') {
      const lado = (k: string) => objeto.dict.get(PDFName.of(k))?.toString() ?? '';
      imagenes.push(`${lado('Width')}×${lado('Height')}`);
      continue;
    }
    if (tipo !== undefined || objeto.dict.has(PDFName.of('Length1'))) continue;
    const flujo = Buffer.from(decodePDFRawStream(objeto).decode()).toString('latin1');
    for (const m of flujo.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) (?:rg|RG)\b/g)) {
      colores.add(aHex(Number(m[1]) * 255, Number(m[2]) * 255, Number(m[3]) * 255));
    }
  }
  return { texto, colores, imagenes };
}

async function leerExcel(bytes: Buffer): Promise<Leido> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(bytes as unknown as ArrayBuffer);
  const partes = [libro.creator, libro.lastModifiedBy, libro.title, libro.company];
  const colores = new Set<string>();
  const color = (argb: string | undefined) => {
    if (argb !== undefined) colores.add(`#${argb.slice(2).toUpperCase()}`);
  };
  for (const hoja of libro.worksheets) {
    partes.push(hoja.name, JSON.stringify(hoja.headerFooter), JSON.stringify(hoja.model.merges));
    hoja.eachRow((fila) => {
      // La letra de la fila se guarda aunque no se vea (T-177 #632).
      color((fila.font as Partial<ExcelJS.Font> | undefined)?.color?.argb);
      fila.eachCell((celda) => {
        partes.push(celda.text);
        const { font, fill } = celda.style;
        color(font?.color?.argb);
        if (fill?.type === 'pattern') color(fill.fgColor?.argb);
      });
    });
  }
  return { texto: partes.join('\n'), colores, imagenes: [] };
}

function reporte(clave: Clave): ReporteAvanceRespuesta {
  const salud = clave === 'sanna';
  const { empresa } = MARCA[clave];
  const avance = { porcentaje: 78, cumplen: 25, asignados: 32 };
  const grupo = (nombre: string) => ({
    id: nombre,
    nombre,
    empresa_id: 'e',
    empresa,
    trabajadores: 8,
    vencidos: 1,
    nota_promedio: 17.2,
    ...avance,
  });
  const persona = (nombre: string, i: number) => ({
    usuario_id: `u${i}`,
    nombre,
    nro_documento: `6110000${i}`,
    cargo: salud ? 'Titular' : 'Operario de planta',
    sede: salud ? 'Lima' : 'Planta Lima',
    area: null,
    empresa: null,
    avance: { porcentaje: 75, cumplen: 3, asignados: 4 },
    por_vencer: 0,
    nota_promedio: 17,
    estado: { codigo: 'al_dia', etiqueta: 'Al día' },
  });
  const curso = salud ? 'Presión alta: mídela y contrólala' : 'Uso correcto de EPP';
  return {
    emitido_en: '2026-12-27T15:00:00.000Z',
    fecha_corte: '2026-12-27',
    periodo: { desde: '2026-12-01', hasta: '2026-12-27' },
    alcance: 'empresa',
    empresa: { id: 'e', razon_social: empresa, ruc: salud ? '' : '20512345671' },
    indicadores: {
      cumplimiento: avance,
      trabajadores: { trabajadores: 13, al_dia: 9 },
      con_cursos_vencidos: 0,
      vencimientos: { vencidos: 0, por_vencer: 0 },
      horas: { total: 38.5, por_trabajador: 3 },
      nota_promedio: 17.4,
      cursos_activos: { total: 6, obligatorios: 0 },
      certificados_vigentes: 25,
    },
    por_area: [],
    por_sede: salud ? [grupo('Lima'), grupo('Arequipa')] : [grupo('Planta Lima')],
    cursos_criticos: [
      {
        curso_id: 'c',
        titulo: curso,
        alto_riesgo: false,
        inscritos: 30,
        nota_promedio: 17.4,
        ...avance,
      },
    ],
    trabajadores: ['Rosa Medina Salas', 'Julio Paredes Luna', 'Camila Paredes Medina'].map(persona),
  };
}

function encuesta(clave: Clave): ResultadosRespuesta {
  return {
    empresa: {
      id: 'e',
      razon_social: MARCA[clave].empresa,
      ruc: clave === 'sanna' ? '' : '20512345671',
    },
    periodo: { desde: '2026-12-01', hasta: '2026-12-27' },
    envios: 10,
    respondidas: 8,
    tasa_respuesta: 80,
    nps: {
      nps: 50,
      promotores: 5,
      pasivos: 2,
      detractores: 1,
      total: 8,
      pct_promotores: 63,
      pct_pasivos: 25,
      pct_detractores: 12,
    },
    satisfaccion: 4.5,
    categorias: [],
    cursos: [{ curso_id: 'c', titulo: 'Curso', respuestas: 8, puntaje: 4.6 }],
    comentarios_total: 0,
    comentarios: [],
    whatsapp: { texto: '', url: '' },
  };
}

const fecha = new Date('2026-12-10T00:00:00Z');
const certificado = (clave: Clave) => ({
  codigo: `${MARCA[clave].prefijo}-${clave === 'sanna' ? 'PRESIO' : 'EPP'}-2026-7KQ2M9XA`,
  trabajador: 'Rosa Medina Salas',
  tipo_documento: 'dni',
  nro_documento: '61100001',
  curso: clave === 'sanna' ? 'Presión alta: mídela y contrólala' : 'Uso correcto de EPP',
  duracion_min: 60,
  nota: 18,
  emitido_en: fecha,
  vence_en: new Date('2027-12-10T00:00:00Z'),
  empresa: MARCA[clave].empresa,
  logo_empresa: null,
  url_verificacion: `https://portal.test/verificar/${MARCA[clave].prefijo}-2026`,
  marca: clave,
});

const DOCUMENTOS: Record<string, (c: Clave) => Promise<Uint8Array>> = {
  'certificado.pdf': (c) => componerPdfCertificado(certificado(c)),
  'reporte-avance.pdf': async (c) => (await generarPdfReporteAvance(reporte(c), c)).contenido,
  'reporte-avance.xlsx': (c) => generarExcelReporteAvance(reporte(c), c),
  'encuesta.pdf': async (c) =>
    (await generarPdfInformeEncuesta(encuesta(c), '2026-12-27', c)).contenido,
  'lista-asistencia.pdf': (c) =>
    pdfListaAsistencia({
      empresa: MARCA[c].empresa,
      ruc: '',
      marca: c,
      charla: {
        tipo: 'capacitacion',
        tema: 'Tema',
        curso: 'Curso',
        fecha: '2026-12-10T10:00:00Z',
        horas: '1',
        sede: null,
        capacitador: 'Ana Ruiz',
        responsable: 'Luis Vega',
      } as never,
      asistentes: [{ nombre: 'Rosa Medina', documento: 'DNI 61100001', cargo: null }],
    }),
  'calificaciones.xlsx': (c) =>
    generarExcelCalificaciones({
      empresa: MARCA[c].empresa,
      corte: fecha,
      exportadoEn: fecha,
      notaMinima: 14,
      vigenciaMeses: 12,
      alertaDias: 30,
      marca: c,
      filas: [],
    }),
};

/** En la lista de asistencia la marca es solo el logo. */
const SIN_NOMBRE = new Set(['lista-asistencia.pdf']);

describe.each(Object.keys(MARCA) as Clave[])(
  'T-172 (#625), RN-ORG-07: todo lo que sale de %s lleva solo su marca',
  (clave) => {
    const m = MARCA[clave];

    it.each(Object.keys(DOCUMENTOS))('%s', async (nombre) => {
      const bytes = (await DOCUMENTOS[nombre]?.(clave)) ?? new Uint8Array();
      // Solo para mirarlos: `GUARDAR_DOCUMENTOS=<carpeta>`.
      const carpeta = process.env.GUARDAR_DOCUMENTOS;
      if (carpeta !== undefined) {
        mkdirSync(join(carpeta, clave), { recursive: true });
        writeFileSync(join(carpeta, clave, nombre), bytes);
      }
      const esPdf = nombre.endsWith('.pdf');
      const { texto, colores, imagenes } = await (esPdf
        ? leerPdf(bytes)
        : leerExcel(Buffer.from(bytes)));
      expect(texto).not.toMatch(m.ajeno);
      if (!SIN_NOMBRE.has(nombre)) expect(texto).toMatch(m.propio);
      expect(colores.size).toBeGreaterThan(0);
      for (const ajeno of m.coloresAjenos) expect([...colores]).not.toContain(ajeno);
      if (esPdf) {
        expect([...colores]).toContain(m.color);
        // El logo de SANNA va en trazos con su verde; el de FeSeguros, en su PNG de siempre.
        if (m.logoVectorial) expect([...colores]).toContain('#35AD55');
        expect(imagenes.length > 0).toBe(!m.logoVectorial);
        if (clave === 'grandia') expect(imagenes).toContain('209×81');
        else expect(imagenes).not.toContain('209×81');
      }
    });

    it('los 60 correos', () => {
      for (const p of CATALOGO_CORREOS) {
        const r = armarMuestraCorreo(p, null, 'https://portal.test', clave);
        const todo = `${r.asunto}\n${r.texto}\n${r.html}`;
        // Los propios del SCTR y de la consola de NOVIT hablan de trabajadores: aquí, solo la marca.
        const ajeno = clave === 'sanna' ? /FeSeguros|Escuela de Prevenci|\bFS-/i : m.ajeno;
        expect(todo, p.clave).not.toMatch(ajeno);
        for (const c of m.coloresAjenos) expect(todo.toUpperCase(), p.clave).not.toContain(c);
        expect(todo, p.clave).toContain(`/marca/${clave}-logo`);
        // Los enlaces a la plataforma abren el portal de la marca; los de FeSeguros no cambian.
        for (const [enlace] of r.html.matchAll(/https:\/\/portal\.test\/(?!marca\/)[^"<\s]*/g)) {
          if (clave === 'feseguros') expect(enlace, p.clave).not.toContain('marca=');
          else expect(enlace, p.clave).toMatch(new RegExp(`/${clave}/|[?;]marca=${clave}`));
        }
      }
    });
  },
);

import { writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { rgb } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { componerPdfCertificado } from '../certificacion/certificados/pdf-certificado.js';
import { leerPdf } from '../certificacion/certificados/pdf-certificado.test.js';
import { generarPdfReporteAvance } from '../reportes/pdf-reporte-avance.js';
import type { ReporteAvanceRespuesta } from '../reportes/reporte-avance.dto.js';
import { LOGOS_PDF } from './logos-pdf.js';
import { colorDeMarca, libroDeMarca } from './marca-documento.js';

vi.setConfig({ testTimeout: 60_000 });

const CERTIFICADO = {
  codigo: 'FS-PRESIO-2026-7KQ2M9XA',
  trabajador: 'Rosa Medina Salas',
  tipo_documento: 'dni',
  nro_documento: '61000001',
  curso: 'Presión alta: mídela y contrólala',
  duracion_min: 60,
  nota: 18,
  emitido_en: new Date('2026-12-10T00:00:00Z'),
  vence_en: new Date('2027-12-10T00:00:00Z'),
  empresa: 'Plan SANNA Base',
  logo_empresa: null,
  url_verificacion: 'https://portal.test/verificar/FS-PRESIO-2026-7KQ2M9XA',
  marca: 'sanna',
};

describe('T-172 (#625): documentos con la marca de la aseguradora (RN-ORG-07)', () => {
  it('RN-CER-01: el certificado lleva su portal y no nombra a la otra marca', async () => {
    const bytes = await componerPdfCertificado(CERTIFICADO);
    if (process.env.GUARDAR_MUESTRAS) writeFileSync(process.env.GUARDAR_MUESTRAS, bytes);
    const { texto } = await leerPdf(bytes);
    expect(texto).toContain('Escuela de Salud SANNA');
    expect(texto).toContain('PLAN SANNA BASE');
    expect(texto).not.toMatch(/FeSeguros|Prevención/);
  });

  it('RN-REP-03: el reporte habla de afiliados, sin RUC ni notas de seguridad en el trabajo', async () => {
    const r = {
      empresa: { id: 'x', razon_social: 'Plan SANNA Base', ruc: '' },
      fecha_corte: '2026-12-27',
      emitido_en: '2026-12-27T15:00:00Z',
      periodo: { desde: '2026-12-01', hasta: '2026-12-27' },
      indicadores: {
        cumplimiento: { porcentaje: 50, cumplen: 1, asignados: 2 },
        trabajadores: { al_dia: 1, trabajadores: 2, porcentaje: 50 },
        con_cursos_vencidos: 0,
        vencimientos: { por_vencer: 0, vencidos: 0 },
        horas: { total: 2, por_trabajador: 1 },
        nota_promedio: 17,
        cursos_activos: { total: 6, obligatorios: 2 },
        certificados_vigentes: 1,
      },
      por_area: [],
      por_sede: [],
      cursos_criticos: [],
      trabajadores: [],
    } as unknown as ReporteAvanceRespuesta;
    const textos = (await generarPdfReporteAvance(r, 'sanna')).textos.join('\n');
    expect(textos).toContain('Escuela de Salud');
    expect(textos).toContain('Afiliados al día');
    expect(textos).not.toMatch(/FeSeguros|Prevención|trabajador|RUC|SUNAFIL|29783/i);
    const deSiempre = (await generarPdfReporteAvance(r)).textos.join('\n');
    expect(deSiempre).toMatch(/FeSeguros[\s\S]*Trabajadores al día[\s\S]*SUNAFIL/);
  });

  it('colores: cambia los de la marca y deja los de estado; en FeSeguros, ninguno', () => {
    const azul = rgb(0x28 / 255, 0x7d / 255, 0xa1 / 255);
    const rojo = rgb(0xb4 / 255, 0x23 / 255, 0x18 / 255);
    expect(colorDeMarca(azul, 'sanna')).toEqual(rgb(0, 0x7a / 255, 0x41 / 255));
    expect(colorDeMarca(rojo, 'sanna')).toBe(rojo);
    expect(colorDeMarca(azul, 'feseguros')).toBe(azul);
    expect(colorDeMarca(azul, null)).toBe(azul);
  });

  it('Excel: textos y hojas en las palabras de la marca', () => {
    const libro = new ExcelJS.Workbook();
    libro.creator = 'Escuela de Prevención FeSeguros';
    libro.addWorksheet('Trabajadores').getCell('A1').value = 'Trabajador';
    libroDeMarca(libro, 'feseguros');
    expect(libro.worksheets[0]?.name).toBe('Trabajadores');
    libroDeMarca(libro, 'sanna');
    expect(libro.creator).toBe('Escuela de Salud SANNA');
    expect(libro.worksheets[0]?.name).toBe('Afiliados');
    expect(libro.worksheets[0]?.getCell('A1').value).toBe('Afiliado');
  });

  it('el logo embebido es un PNG de 1174×382', () => {
    const png = Buffer.from(LOGOS_PDF.sanna ?? '', 'base64');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1174, 382]);
  });
});

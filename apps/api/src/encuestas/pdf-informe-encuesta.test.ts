import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { ResultadosRespuesta } from './encuestas.dto.js';
import { generarPdfInformeEncuesta, TEXTOS_INFORME } from './pdf-informe-encuesta.js';

// HU-A11 (#82), CP-ENC-09 y RN-REP-01: contenido del informe PDF de la encuesta.

const base: ResultadosRespuesta = {
  empresa: { id: 'e1', razon_social: 'Empresa Andina S.A.C.', ruc: '20100200300' },
  periodo: { desde: '2026-07-01', hasta: '2026-07-31' },
  envios: 34,
  respondidas: 25,
  tasa_respuesta: 74,
  nps: {
    nps: -10,
    promotores: 5,
    pasivos: 10,
    detractores: 10,
    total: 25,
    pct_promotores: 20,
    pct_pasivos: 40,
    pct_detractores: 40,
  },
  satisfaccion: 4.5,
  categorias: [
    {
      categoria_id: 'contenido',
      nombre: 'Contenido',
      promedio: 4,
      preguntas: 2,
      respuestas: 50,
      porcentaje: 80,
    },
    {
      categoria_id: 'seguridad',
      nombre: 'Seguridad',
      promedio: null,
      preguntas: 0,
      respuestas: 0,
      porcentaje: null,
    },
  ],
  cursos: [{ curso_id: 'c1', titulo: 'Trabajos en altura', respuestas: 12, puntaje: 4.6 }],
  comentarios_total: 1,
  comentarios: [
    {
      texto: 'El instructor explicó muy bien el uso del arnés.',
      autor: 'Juan Q.',
      curso: 'Trabajos en altura',
      puntaje: 4.8,
      respondido_en: '2026-07-10T15:00:00.000Z',
    },
  ],
  whatsapp: { texto: '', url: '' },
};

describe('Informe PDF de la encuesta (HU-A11 #82)', () => {
  it('CP-ENC-09 · RN-REP-01: marca FeSeguros, «Plataforma operada por NOVIT Learning» y la sección 3 por categoría', async () => {
    const pdf = await generarPdfInformeEncuesta(base, '2026-08-01');
    const texto = pdf.textos.join('\n');
    expect(texto).toContain('FeSeguros');
    expect(texto).toContain('Plataforma operada por NOVIT Learning');
    expect(texto).toContain(TEXTOS_INFORME.categorias);
    expect(texto).toContain('3. Promedio por categoría de evaluación');
    expect(texto).toContain('4.0 / 5');
    expect(texto).toContain('Sin respuestas');
    expect(texto).toContain('Empresa Andina S.A.C.');
    // Helvetica no tiene «−»: el NPS negativo sale con guion.
    expect(texto).toContain('-10');
    expect(texto).toContain('Juan Q.');
    const doc = await PDFDocument.load(pdf.contenido);
    expect(doc.getTitle()).toContain('Empresa Andina S.A.C.');
  });

  it('decisión #58: sin comentarios (admin de aseguradora) no hay sección 5 ni textos de trabajadores', async () => {
    const pdf = await generarPdfInformeEncuesta(
      Object.assign({}, base, { comentarios: null }),
      '2026-08-01',
    );
    const texto = pdf.textos.join('\n');
    expect(texto).not.toContain('5. Comentarios');
    expect(texto).not.toContain('arnés');
    expect(texto).not.toContain('Juan Q.');
  });

  it('sin respuestas el informe se genera con guiones', async () => {
    const pdf = await generarPdfInformeEncuesta(
      Object.assign({}, base, {
        respondidas: 0,
        tasa_respuesta: 0,
        satisfaccion: null,
        nps: Object.assign({}, base.nps, {
          nps: null,
          promotores: 0,
          pasivos: 0,
          detractores: 0,
          total: 0,
        }),
        categorias: [],
        cursos: [],
        comentarios_total: 0,
        comentarios: [],
      }),
      '2026-08-01',
    );
    expect(pdf.textos.join('\n')).toContain('Aún no hay comentarios en el periodo.');
  });
});

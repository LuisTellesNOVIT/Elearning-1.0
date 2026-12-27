import { logoDePdf } from '../marcas/logos-pdf.js';
import { LOGO_FESEGUROS_PNG_BASE64 } from '../reportes/marca-pdf.js';
import {
  fechaReporte,
  marcaPorClave,
  PIE_NOVIT,
  textoDeMarca,
  textoNps,
  textoPeriodoEncuesta,
  textoSobre5,
} from '@novit/reglas';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import {
  ANCHO,
  AZUL,
  BLANCO,
  GRIS,
  Lienzo,
  LINEA,
  MARGEN,
  type PdfReporte,
  ROJO,
  TINTA,
  UTIL,
  VERDE,
  AMBAR,
} from '../reportes/pdf-reporte-avance.js';
import type { ResultadosRespuesta } from './encuestas.dto.js';

const NUMERO = new Intl.NumberFormat('es-PE');
const numero = (n: number): string => NUMERO.format(n);
const pct = (p: number | null): string => (p === null ? '—' : `${p} %`);

/** Textos fijos del informe (prototipo «Informe de Encuesta - Cliente»). */
export const TEXTOS_INFORME = {
  titulo: 'INFORME DE ENCUESTA DE SATISFACCIÓN',
  categorias: '3. Promedio por categoría de evaluación',
  notaCategorias:
    'Cada pregunta de la encuesta pertenece a una categoría. Las preguntas de 0 a 10 se convierten a escala de 5 para comparar.',
  nota: 'Encuesta identificada de preguntas categorizadas más comentario abierto. Metodología NPS estándar (% promotores - % detractores). Las respuestas son privadas: el detalle lo ven solo el admin de la empresa y NOVIT.',
} as const;

const etiquetaNps = (nps: number | null): string =>
  nps === null ? 'Sin respuestas' : nps >= 50 ? 'Excelente' : nps >= 0 ? 'Bueno' : 'Por mejorar';

/**
 * Informe PDF de la encuesta (HU-A11 #82; RN-REP-01, CP-ENC-09): marca FeSeguros, «Plataforma
 * operada por NOVIT Learning», indicadores, distribución NPS, promedio por categoría de evaluación
 * (sección 3), cursos y, si quien lo pidió puede verlos, los comentarios (decisión #58). Mismo lienzo
 * que el reporte de avance (P-101 #199).
 */
export async function generarPdfInformeEncuesta(
  r: ResultadosRespuesta,
  corte: string,
  marca?: string | null,
): Promise<PdfReporte> {
  const doc = await PDFDocument.create();
  const empresa = r.empresa?.razon_social ?? 'Consolidado';
  doc.setTitle(`Informe de encuesta de satisfacción · ${empresa}`);
  doc.setAuthor('NOVIT Learning');
  doc.setProducer('NOVIT Learning');
  doc.setCreator(textoDeMarca('Escuela de Prevención FeSeguros', marcaPorClave(marca)));
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await logoDePdf(doc, marca, LOGO_FESEGUROS_PNG_BASE64);
  const l = new Lienzo(doc, normal, negrita, marca);

  // ── Encabezado con la marca FeSeguros ──────────────────────────────────────
  const logoAlto = 26;
  const logoAncho = (logo.width / logo.height) * logoAlto;
  logo.dibujar(l.pagina, { x: MARGEN, y: l.y - logoAlto, width: logoAncho, height: logoAlto });
  l.textos.push(l.marca.nombre);
  const derecha = 'Escuela de Prevención';
  l.escribir(derecha, ANCHO - MARGEN - l.ancho(derecha, 10, true), l.y - 12, {
    tam: 10,
    negrita: true,
    color: AZUL,
  });
  l.y -= logoAlto + 14;

  const banda = 84;
  l.pagina.drawRectangle({
    x: MARGEN,
    y: l.y - banda,
    width: UTIL,
    height: banda,
    color: l.color(AZUL),
  });
  l.escribir(TEXTOS_INFORME.titulo, MARGEN + 16, l.y - 22, {
    tam: 9,
    negrita: true,
    color: BLANCO,
  });
  l.escribir(empresa, MARGEN + 16, l.y - 44, {
    tam: 17,
    negrita: true,
    color: BLANCO,
    ancho: UTIL - 170,
  });
  const linea = `Periodo: ${textoPeriodoEncuesta(r.periodo, corte)} · Emitido: ${fechaReporte(corte)}${
    r.empresa === null || r.empresa.ruc === '' ? '' : ` · RUC ${r.empresa.ruc}`
  }`;
  l.escribir(linea, MARGEN + 16, l.y - 64, { tam: 8.5, color: BLANCO, ancho: UTIL - 170 });
  const xDer = MARGEN + UTIL - 16;
  const respondidas = numero(r.respondidas);
  l.escribir(respondidas, xDer - l.ancho(respondidas, 20, true), l.y - 34, {
    tam: 20,
    negrita: true,
    color: BLANCO,
  });
  const etiqueta = 'encuestas respondidas';
  l.escribir(etiqueta, xDer - l.ancho(etiqueta, 8), l.y - 46, { tam: 8, color: BLANCO });
  const tasa = `${pct(r.tasa_respuesta)} tasa de respuesta`;
  l.escribir(tasa, xDer - l.ancho(tasa, 9, true), l.y - 64, {
    tam: 9,
    negrita: true,
    color: BLANCO,
  });
  l.y -= banda + 6;

  // ── 1. Indicadores clave ─────────────────────────────────────────────────
  l.seccion('1. Indicadores clave');
  const kpis: [string, string, string][] = [
    // Helvetica (WinAnsi) no tiene «−»: el NPS negativo va con guion.
    ['NPS global', textoNps(r.nps.nps).replace('−', '-'), etiquetaNps(r.nps.nps)],
    ['Satisfacción media', `${textoSobre5(r.satisfaccion)}/5`, 'promedio de todas las preguntas'],
    ['Tasa de respuesta', pct(r.tasa_respuesta), `${numero(r.respondidas)} de ${numero(r.envios)}`],
    [
      'Comentarios abiertos',
      numero(r.comentarios_total),
      r.respondidas === 0
        ? 'sin respuestas'
        : `${pct(Math.round((r.comentarios_total / r.respondidas) * 100))} de respondientes`,
    ],
  ];
  const anchoKpi = (UTIL - 3 * 8) / 4;
  const altoKpi = 58;
  l.reservar(altoKpi + 8);
  kpis.forEach(([titulo, valor, nota], col) => {
    const x = MARGEN + col * (anchoKpi + 8);
    l.pagina.drawRectangle({
      x,
      y: l.y - altoKpi,
      width: anchoKpi,
      height: altoKpi,
      color: col === 0 ? l.color(rgb(0xe6 / 255, 0xf3 / 255, 0xfb / 255)) : BLANCO,
      borderColor: l.color(LINEA),
      borderWidth: 1,
    });
    l.escribir(titulo, x + 8, l.y - 14, {
      tam: 7.5,
      negrita: true,
      color: GRIS,
      ancho: anchoKpi - 14,
    });
    l.escribir(valor, x + 8, l.y - 34, { tam: 16, negrita: true, color: TINTA });
    l.escribir(nota, x + 8, l.y - 48, { tam: 7, color: GRIS, ancho: anchoKpi - 14 });
  });
  l.y -= altoKpi + 8;

  // ── 2. Distribución NPS ──────────────────────────────────────────────────
  l.seccion('2. Distribución NPS');
  l.reservar(40);
  const total = r.nps.total;
  const tramos: [number, ReturnType<typeof rgb>][] = [
    [r.nps.promotores, VERDE],
    [r.nps.pasivos, AMBAR],
    [r.nps.detractores, ROJO],
  ];
  let x = MARGEN;
  l.pagina.drawRectangle({
    x: MARGEN,
    y: l.y - 14,
    width: UTIL,
    height: 12,
    color: l.color(LINEA),
  });
  if (total > 0) {
    for (const [n, color] of tramos) {
      const ancho = (n / total) * UTIL;
      if (ancho > 0) l.pagina.drawRectangle({ x, y: l.y - 14, width: ancho, height: 12, color });
      x += ancho;
    }
  }
  l.y -= 28;
  l.escribir(
    `Promotores (9-10): ${numero(r.nps.promotores)} · Pasivos (7-8): ${numero(r.nps.pasivos)} · Detractores (0-6): ${numero(r.nps.detractores)}`,
    MARGEN,
    l.y,
    { tam: 8.5, color: TINTA },
  );
  l.y -= 6;

  // ── 3. Promedio por categoría de evaluación ──────────────────────────────
  l.seccion(TEXTOS_INFORME.categorias);
  l.y -= 4;
  l.parrafo(TEXTOS_INFORME.notaCategorias, MARGEN, UTIL, 8, GRIS);
  l.y -= 4;
  l.tabla(
    [
      { titulo: 'Categoría', ancho: 250 },
      { titulo: 'Preguntas', ancho: 85, alinear: 'derecha' },
      { titulo: 'Promedio', ancho: 95, alinear: 'derecha' },
      { titulo: '%', ancho: UTIL - 430, alinear: 'derecha' },
    ],
    r.categorias.map((c) => ({
      celdas: [
        c.nombre,
        numero(c.preguntas),
        c.promedio === null ? 'Sin respuestas' : `${textoSobre5(c.promedio)} / 5`,
        pct(c.porcentaje),
      ],
    })),
  );

  // ── 4. Cursos mejor y peor evaluados ─────────────────────────────────────
  l.seccion('4. Cursos mejor y peor evaluados');
  l.tabla(
    [
      { titulo: 'Curso', ancho: 300 },
      { titulo: 'Respuestas', ancho: 100, alinear: 'derecha' },
      { titulo: 'Puntaje', ancho: UTIL - 400, alinear: 'derecha' },
    ],
    r.cursos.map((c) => ({
      celdas: [c.titulo, numero(c.respuestas), `${textoSobre5(c.puntaje)} / 5`],
    })),
  );

  // ── 5. Comentarios destacados (solo admin de la empresa y NOVIT, decisión #58) ─
  if (r.comentarios !== null) {
    l.seccion('5. Comentarios destacados');
    if (r.comentarios.length === 0) {
      l.y -= 8;
      l.escribir('Aún no hay comentarios en el periodo.', MARGEN, l.y, { tam: 8.5, color: GRIS });
      l.y -= 6;
    }
    for (const c of r.comentarios.slice(0, 8)) {
      l.reservar(40);
      l.y -= 8;
      l.parrafo(`«${c.texto}»`, MARGEN, UTIL, 8.5, TINTA);
      l.escribir(
        `— ${c.autor} · ${c.curso}${c.puntaje === null ? '' : ` · ${textoSobre5(c.puntaje)}/5`}`,
        MARGEN,
        l.y,
        { tam: 7.5, color: GRIS, ancho: UTIL },
      );
      l.y -= 6;
    }
  }

  // ── Nota ────────────────────────────────────────────────────────────────
  l.reservar(50);
  l.y -= 16;
  l.escribir('Nota.', MARGEN, l.y, { tam: 8.5, negrita: true });
  l.y -= 12;
  l.parrafo(TEXTOS_INFORME.nota, MARGEN, UTIL, 8, TINTA);

  // ── Pie en todas las páginas (RN-REP-03) ───────────────────────────────────
  const paginas = doc.getPages();
  paginas.forEach((p, k) => {
    l.pagina = p;
    p.drawLine({
      start: { x: MARGEN, y: MARGEN + 26 },
      end: { x: ANCHO - MARGEN, y: MARGEN + 26 },
      thickness: 0.5,
      color: l.color(LINEA),
    });
    l.escribir(
      'Documento generado automáticamente por NOVIT Learning · Confidencial',
      MARGEN,
      MARGEN + 14,
      { tam: 7, color: GRIS },
    );
    l.escribir(`${empresa} · ${fechaReporte(corte)}`, MARGEN, MARGEN + 4, { tam: 7, color: GRIS });
    const pieMarca = 'FeSeguros · Escuela de Prevención';
    l.escribir(pieMarca, ANCHO - MARGEN - l.ancho(pieMarca, 7), MARGEN + 14, {
      tam: 7,
      color: GRIS,
    });
    const pie = `${PIE_NOVIT} · Página ${k + 1} de ${paginas.length}`;
    l.escribir(pie, ANCHO - MARGEN - l.ancho(pie, 7, true), MARGEN + 4, {
      tam: 7,
      negrita: true,
      color: AZUL,
    });
  });

  return { contenido: Buffer.from(await doc.save()), textos: l.textos };
}

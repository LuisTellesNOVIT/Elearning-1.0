import {
  fechaReporte,
  marcaPorClave,
  type MarcaPortal,
  MENSAJES_REPORTE,
  MUESTRA_PDF,
  NOTA_CUMPLIMIENTO_LEY,
  PIE_NOVIT,
  textoAvance,
  textoDeMarca,
  textoNota,
  textoPeriodo,
} from '@novit/reglas';
import { type PDFFont, type PDFPage, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { logoDePdf } from '../marcas/logos-pdf.js';
import { colorDeMarca } from '../marcas/marca-documento.js';
import { LOGO_FESEGUROS_PNG_BASE64 } from './marca-pdf.js';
import type { ReporteAvanceRespuesta } from './reporte-avance.dto.js';

/**
 * PDF del reporte de avance en el servidor (RN-REP-03, P-101 #199): el mismo diseño que la vista
 * imprimible /admin/reportes/avance/imprimir y que el entregable «Reporte de avance» del prototipo,
 * con la marca FeSeguros, la nota de la Ley 29783 y «Plataforma operada por NOVIT Learning». Lo usan
 * POST /reportes/avance/pdf y los envíos programados.
 *
 * Usa Helvetica (fuente estándar del PDF, codificación WinAnsi): cubre el español, «», · y –. Lo que
 * no tiene se reemplaza para que un nombre raro no rompa el archivo.
 */

export const TIPO_PDF = 'application/pdf';

export const ANCHO = 595.28;
export const ALTO = 841.89;
export const MARGEN = 40;
export const UTIL = ANCHO - 2 * MARGEN;

export const AZUL = rgb(0x28 / 255, 0x7d / 255, 0xa1 / 255);
export const TINTA = rgb(0x1b / 255, 0x3a / 255, 0x4b / 255);
export const GRIS = rgb(0x5a / 255, 0x71 / 255, 0x84 / 255);
export const LINEA = rgb(0xe4 / 255, 0xea / 255, 0xf2 / 255);
export const FONDO = rgb(0xf6 / 255, 0xf8 / 255, 0xfb / 255);
export const BLANCO = rgb(1, 1, 1);
export const ROJO = rgb(0xb4 / 255, 0x23 / 255, 0x18 / 255);
export const VERDE = rgb(0x1e / 255, 0x7b / 255, 0x46 / 255);
export const AMBAR = rgb(0x9a / 255, 0x5b / 255, 0x00 / 255);

const NUMERO = new Intl.NumberFormat('es-PE');
const numero = (n: number): string => NUMERO.format(n);
const pct = (p: number | null): string => (p === null ? '—' : `${p} %`);

export interface PdfReporte {
  contenido: Buffer;
  /** Textos escritos, en orden: las pruebas revisan el contenido sin leer el PDF (CP-REP-08). */
  textos: string[];
}

export interface Columna {
  titulo: string;
  ancho: number;
  alinear?: 'izquierda' | 'derecha';
}

/** Lienzo A4 con Helvetica; lo comparte el informe de encuesta (HU-A11 #82). */
export class Lienzo {
  pagina!: PDFPage;
  y = 0;
  readonly textos: string[] = [];
  readonly marca: MarcaPortal;
  private readonly caracteres: Set<number>;

  constructor(
    private readonly doc: PDFDocument,
    private readonly normal: PDFFont,
    readonly negrita: PDFFont,
    /** `aseguradora.clave` (T-172 #625); sin ella, FeSeguros. */
    marca?: string | null,
  ) {
    this.marca = marcaPorClave(marca);
    this.caracteres = new Set(normal.getCharacterSet());
    this.nuevaPagina();
  }

  /** El color del documento en su marca. */
  color(c: ReturnType<typeof rgb>): ReturnType<typeof rgb> {
    return colorDeMarca(c, this.marca.clave);
  }

  /** En las palabras de la marca y sin lo que Helvetica (WinAnsi) no puede escribir. */
  seguro(texto: string): string {
    return Array.from(textoDeMarca(texto, this.marca))
      .map((c) => (this.caracteres.has(c.codePointAt(0) ?? 0) ? c : '?'))
      .join('');
  }

  nuevaPagina(): void {
    this.pagina = this.doc.addPage([ANCHO, ALTO]);
    this.y = ALTO - MARGEN;
  }

  /** Salta de página si no caben `alto` puntos antes del pie. */
  reservar(alto: number): void {
    if (this.y - alto < MARGEN + 40) this.nuevaPagina();
  }

  escribir(
    texto: string,
    x: number,
    y: number,
    opciones: {
      tam?: number;
      negrita?: boolean;
      color?: ReturnType<typeof rgb>;
      ancho?: number;
    } = {},
  ): void {
    const fuente = opciones.negrita === true ? this.negrita : this.normal;
    const tam = opciones.tam ?? 9;
    let limpio = this.seguro(texto);
    if (opciones.ancho !== undefined) {
      while (limpio.length > 1 && fuente.widthOfTextAtSize(limpio, tam) > opciones.ancho) {
        limpio = `${limpio.slice(0, -2)}…`;
        if (!this.caracteres.has(0x2026)) limpio = limpio.replace('…', '.');
      }
    }
    this.textos.push(limpio);
    this.pagina.drawText(limpio, {
      x,
      y,
      size: tam,
      font: fuente,
      color: this.color(opciones.color ?? TINTA),
    });
  }

  ancho(texto: string, tam: number, negrita = false): number {
    return (negrita ? this.negrita : this.normal).widthOfTextAtSize(this.seguro(texto), tam);
  }

  /** Párrafo con saltos de línea dentro de `ancho`. Devuelve la altura usada. */
  parrafo(texto: string, x: number, ancho: number, tam: number, color = TINTA): number {
    const palabras = this.seguro(texto).split(' ');
    const lineas: string[] = [];
    let actual = '';
    for (const p of palabras) {
      const prueba = actual === '' ? p : `${actual} ${p}`;
      if (this.normal.widthOfTextAtSize(prueba, tam) > ancho && actual !== '') {
        lineas.push(actual);
        actual = p;
      } else actual = prueba;
    }
    if (actual !== '') lineas.push(actual);
    for (const l of lineas) {
      this.escribir(l, x, this.y, { tam, color });
      this.y -= tam + 3;
    }
    return lineas.length * (tam + 3);
  }

  seccion(titulo: string): void {
    this.reservar(60);
    this.y -= 14;
    this.escribir(titulo, MARGEN, this.y, { tam: 11, negrita: true, color: AZUL });
    this.y -= 8;
  }

  tabla(
    columnas: Columna[],
    filas: { celdas: string[]; colores?: (ReturnType<typeof rgb> | undefined)[] }[],
  ): void {
    const alto = 16;
    const encabezado = () => {
      this.reservar(alto * 2);
      this.pagina.drawRectangle({
        x: MARGEN,
        y: this.y - alto + 4,
        width: UTIL,
        height: alto,
        color: this.color(FONDO),
      });
      let x = MARGEN + 6;
      for (const c of columnas) {
        const t = textoDeMarca(c.titulo, this.marca).toUpperCase();
        const tx = c.alinear === 'derecha' ? x + c.ancho - 12 - this.ancho(t, 7, true) : x;
        this.escribir(t, tx, this.y - 7, { tam: 7, negrita: true, color: GRIS });
        x += c.ancho;
      }
      this.y -= alto;
    };
    encabezado();
    for (const f of filas) {
      if (this.y - alto < MARGEN + 40) {
        this.nuevaPagina();
        encabezado();
      }
      let x = MARGEN + 6;
      f.celdas.forEach((celda, i) => {
        const c = columnas[i] as Columna;
        const tx = c.alinear === 'derecha' ? x + c.ancho - 12 - this.ancho(celda, 8.5) : x;
        this.escribir(celda, tx, this.y - 7, {
          tam: 8.5,
          color: f.colores?.[i] ?? TINTA,
          ancho: c.ancho - 10,
        });
        x += c.ancho;
      });
      this.pagina.drawLine({
        start: { x: MARGEN, y: this.y - alto + 4 },
        end: { x: MARGEN + UTIL, y: this.y - alto + 4 },
        thickness: 0.5,
        color: this.color(LINEA),
      });
      this.y -= alto;
    }
  }
}

const colorEstado = (codigo: string) =>
  codigo === 'sin_detalle'
    ? GRIS
    : codigo === 'al_dia'
      ? VERDE
      : codigo === 'vencido'
        ? ROJO
        : AMBAR;

/** Arma el PDF del reporte de una empresa (P-101: siempre de una empresa). */
export async function generarPdfReporteAvance(
  r: ReporteAvanceRespuesta,
  marca?: string | null,
): Promise<PdfReporte> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Reporte de avance de capacitación · ${r.empresa?.razon_social ?? ''}`);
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

  const banda = 92;
  l.pagina.drawRectangle({
    x: MARGEN,
    y: l.y - banda,
    width: UTIL,
    height: banda,
    color: l.color(AZUL),
  });
  const trabajadores = r.indicadores.trabajadores.trabajadores;
  const sedes = r.por_sede.map((s) => s.nombre);
  l.escribir('REPORTE DE AVANCE DE CAPACITACIÓN', MARGEN + 16, l.y - 22, {
    tam: 9,
    negrita: true,
    color: BLANCO,
  });
  l.escribir(r.empresa?.razon_social ?? 'Consolidado', MARGEN + 16, l.y - 44, {
    tam: 17,
    negrita: true,
    color: BLANCO,
    ancho: UTIL - 150,
  });
  const linea = `Periodo: ${textoPeriodo(r.periodo)} · Emitido: ${fechaReporte(r.fecha_corte)}${
    r.empresa === null || r.empresa.ruc === '' ? '' : ` · RUC ${r.empresa.ruc}`
  }`;
  l.escribir(linea, MARGEN + 16, l.y - 64, { tam: 8.5, color: BLANCO, ancho: UTIL - 150 });
  const xDer = MARGEN + UTIL - 16;
  const cifra = numero(trabajadores);
  l.escribir(cifra, xDer - l.ancho(cifra, 20, true), l.y - 34, {
    tam: 20,
    negrita: true,
    color: BLANCO,
  });
  l.escribir('trabajadores', xDer - l.ancho('trabajadores', 8), l.y - 46, {
    tam: 8,
    color: BLANCO,
  });
  const textoSedes = `${sedes.length} ${sedes.length === 1 ? 'sede' : 'sedes'}`;
  l.escribir(textoSedes, xDer - l.ancho(textoSedes, 9, true), l.y - 64, {
    tam: 9,
    negrita: true,
    color: BLANCO,
  });
  const nombresSedes = sedes.slice(0, 4).join(' · ');
  l.escribir(nombresSedes, xDer - Math.min(130, l.ancho(nombresSedes, 7.5)), l.y - 76, {
    tam: 7.5,
    color: BLANCO,
    ancho: 130,
  });
  l.y -= banda + 6;

  // ── 1. Indicadores clave ───────────────────────────────────────────────────
  const i = r.indicadores;
  l.seccion('1. Indicadores clave (KPIs)');
  const kpis: [string, string, string][] = [
    [
      'Cumplimiento general',
      pct(i.cumplimiento.porcentaje),
      `${numero(i.cumplimiento.cumplen)} de ${numero(i.cumplimiento.asignados)} cursos obligatorios`,
    ],
    [
      'Trabajadores al día',
      numero(i.trabajadores.al_dia),
      `de ${numero(i.trabajadores.trabajadores)}`,
    ],
    ['Con cursos vencidos', numero(i.con_cursos_vencidos), 'requieren acción'],
    ['Cert. por vencer', numero(i.vencimientos.por_vencer), 'próximos 30 días'],
    [
      'Horas de capacitación',
      `${i.horas.total.toLocaleString('es-PE')} h`,
      i.horas.por_trabajador === null
        ? 'sin trabajadores activos'
        : `${i.horas.por_trabajador.toLocaleString('es-PE')} h por trabajador`,
    ],
    ['Nota promedio', textoNota(i.nota_promedio), 'promedio de calificaciones'],
    [
      'Cursos activos',
      numero(i.cursos_activos.total),
      `${numero(i.cursos_activos.obligatorios)} obligatorios`,
    ],
    ['Certificados vigentes', numero(i.certificados_vigentes), 'verificables por QR'],
  ];
  const anchoKpi = (UTIL - 3 * 8) / 4;
  const altoKpi = 58;
  for (let fila = 0; fila < 2; fila++) {
    l.reservar(altoKpi + 8);
    for (let col = 0; col < 4; col++) {
      const [titulo, valor, nota] = kpis[fila * 4 + col] as [string, string, string];
      const x = MARGEN + col * (anchoKpi + 8);
      l.pagina.drawRectangle({
        x,
        y: l.y - altoKpi,
        width: anchoKpi,
        height: altoKpi,
        color: fila === 0 && col === 0 ? l.color(rgb(0xe6 / 255, 0xf3 / 255, 0xfb / 255)) : BLANCO,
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
    }
    l.y -= altoKpi + 8;
  }

  // ── 2. Cumplimiento por área ───────────────────────────────────────────────
  l.seccion('2. Cumplimiento por área');
  l.tabla(
    [
      { titulo: 'Área', ancho: 200 },
      { titulo: 'Trabajadores', ancho: 85, alinear: 'derecha' },
      { titulo: 'Cumplimiento', ancho: 85, alinear: 'derecha' },
      { titulo: 'Vencidos', ancho: 70, alinear: 'derecha' },
      { titulo: 'Nota prom.', ancho: UTIL - 440, alinear: 'derecha' },
    ],
    r.por_area.map((a) => ({
      celdas: [
        a.nombre,
        numero(a.trabajadores),
        pct(a.porcentaje),
        numero(a.vencidos),
        textoNota(a.nota_promedio),
      ],
      colores: [undefined, undefined, undefined, a.vencidos > 0 ? ROJO : undefined],
    })),
  );

  // ── 3. Ranking de sedes ────────────────────────────────────────────────────
  l.seccion('3. Ranking de sedes');
  l.tabla(
    [
      { titulo: '#', ancho: 30 },
      { titulo: 'Sede', ancho: 200 },
      { titulo: 'Trabajadores', ancho: 90, alinear: 'derecha' },
      { titulo: 'Cumplimiento', ancho: 90, alinear: 'derecha' },
      { titulo: 'Nota prom.', ancho: UTIL - 410, alinear: 'derecha' },
    ],
    r.por_sede.map((s, k) => ({
      celdas: [
        String(k + 1),
        s.nombre,
        numero(s.trabajadores),
        pct(s.porcentaje),
        textoNota(s.nota_promedio),
      ],
    })),
  );

  // ── 4. Cursos más críticos ─────────────────────────────────────────────────
  l.seccion('4. Cursos más críticos');
  l.tabla(
    [
      { titulo: 'Curso', ancho: 255 },
      { titulo: 'Inscritos', ancho: 85, alinear: 'derecha' },
      { titulo: 'Completado', ancho: 85, alinear: 'derecha' },
      { titulo: 'Nota', ancho: UTIL - 425, alinear: 'derecha' },
    ],
    r.cursos_criticos.map((c) => ({
      celdas: [c.titulo, numero(c.inscritos), pct(c.porcentaje), textoNota(c.nota_promedio)],
    })),
  );

  // RN-SEG-15: los cursos que no muestran personas, con sus cantidades.
  if (r.privacidad !== undefined) {
    l.seccion(r.privacidad.mensaje);
    l.tabla(
      [
        { titulo: 'Curso', ancho: 215 },
        { titulo: 'Personas', ancho: 140, alinear: 'derecha' },
        { titulo: 'Terminaron', ancho: UTIL - 355, alinear: 'derecha' },
      ],
      [
        ...r.privacidad.cursos.map((c) => ({
          celdas: [c.titulo, c.personas.texto, c.terminaron.texto],
        })),
        ...(r.privacidad.familiares === null
          ? []
          : [{ celdas: ['Familiares que participan', r.privacidad.familiares.texto, ''] }]),
      ],
    );
  }

  // ── 5. Detalle por trabajador (muestra) ────────────────────────────────────
  l.seccion('5. Detalle por trabajador (muestra)');
  l.tabla(
    [
      { titulo: 'Trabajador', ancho: 130 },
      { titulo: 'Cargo', ancho: 95 },
      { titulo: 'Sede', ancho: 75 },
      { titulo: 'Avance', ancho: 75 },
      { titulo: 'Venc.', ancho: 40, alinear: 'derecha' },
      { titulo: 'Nota', ancho: 45, alinear: 'derecha' },
      { titulo: 'Estado', ancho: UTIL - 460 },
    ],
    r.trabajadores.slice(0, MUESTRA_PDF).map((t) => ({
      celdas: [
        t.nombre,
        t.cargo ?? '—',
        t.sede ?? '—',
        textoAvance(t.avance),
        t.por_vencer === null ? '—' : numero(t.por_vencer),
        t.nota_promedio === null ? '—' : t.nota_promedio.toFixed(1),
        t.estado.etiqueta,
      ],
      colores: [
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        colorEstado(t.estado.codigo),
      ],
    })),
  );
  l.y -= 6;
  l.reservar(14);
  l.escribir(MENSAJES_REPORTE.muestra(r.trabajadores.length), MARGEN, l.y - 6, {
    tam: 7.5,
    color: GRIS,
  });
  l.y -= 18;

  // ── Nota de cumplimiento (Ley 29783) ───────────────────────────────────────
  // Es de seguridad en el trabajo: no va en un plan de salud (T-172 #625).
  if (l.marca.tipo === 'seguros') {
    l.reservar(60);
    const inicio = l.y;
    l.y -= 14;
    l.escribir('Nota de cumplimiento.', MARGEN + 10, l.y, { tam: 8.5, negrita: true });
    l.y -= 12;
    l.parrafo(NOTA_CUMPLIMIENTO_LEY, MARGEN + 10, UTIL - 20, 8, TINTA);
    l.pagina.drawRectangle({
      x: MARGEN,
      y: l.y - 4,
      width: UTIL,
      height: inicio - l.y + 4,
      borderColor: l.color(AZUL),
      borderWidth: 1,
    });
  }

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
    if (l.marca.tipo === 'seguros') {
      l.escribir(
        'Válido como evidencia para el Sistema de Gestión SST · SUNAFIL',
        MARGEN,
        MARGEN + 4,
        {
          tam: 7,
          color: GRIS,
        },
      );
    }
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

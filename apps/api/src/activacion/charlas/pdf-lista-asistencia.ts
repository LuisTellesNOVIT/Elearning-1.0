import { logoDePdf } from '../../marcas/logos-pdf.js';
import { LOGO_FESEGUROS_PNG_BASE64 } from '../../reportes/marca-pdf.js';
import { ETIQUETAS_TIPO_CHARLA } from '@novit/reglas';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { AZUL, GRIS, Lienzo, MARGEN, UTIL } from '../../reportes/pdf-reporte-avance.js';
import type { CharlaRespuesta } from './charlas.dto.js';

const fecha = (iso: string): string =>
  new Date(iso).toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * «Imprimir lista de asistencia» (RN-ACT-12, P-119 #218): la hoja con los datos de la charla y los
 * asistentes, con una columna para la firma, lista para firmar y escanear.
 */
export async function pdfListaAsistencia(d: {
  empresa: string;
  ruc: string;
  /** `aseguradora.clave` (T-172 #625). */
  marca?: string | null;
  charla: CharlaRespuesta;
  asistentes: { nombre: string; documento: string; cargo: string | null }[];
}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Lista de asistencia · ${d.charla.tema}`);
  doc.setLanguage('es-PE');
  doc.setAuthor('NOVIT Learning');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await logoDePdf(doc, d.marca, LOGO_FESEGUROS_PNG_BASE64);
  const l = new Lienzo(doc, normal, negrita, d.marca);
  const logoAlto = 24;
  logo.dibujar(l.pagina, {
    x: MARGEN,
    y: l.y - logoAlto,
    width: (logo.width / logo.height) * logoAlto,
    height: logoAlto,
  });
  l.y -= logoAlto + 22;
  l.escribir(
    'REGISTRO DE INDUCCIÓN, CAPACITACIÓN, ENTRENAMIENTO Y SIMULACROS DE EMERGENCIA',
    MARGEN,
    l.y,
    {
      tam: 9,
      negrita: true,
      color: AZUL,
      ancho: UTIL,
    },
  );
  l.y -= 18;
  const c = d.charla;
  const datos: [string, string][] = [
    ['Razón social', d.ruc === '' ? d.empresa : `${d.empresa} · RUC ${d.ruc}`],
    ['Tipo', ETIQUETAS_TIPO_CHARLA[c.tipo]],
    ['Tema', c.tema],
    ['Curso', c.curso],
    ['Fecha', fecha(c.fecha)],
    ['Horas', c.horas],
    ['Sede', c.sede ?? '—'],
    ['Capacitador', c.capacitador],
    ['Responsable', c.responsable],
  ];
  for (const [k, v] of datos) {
    l.escribir(k, MARGEN, l.y, { tam: 9, negrita: true, color: GRIS });
    l.escribir(v, MARGEN + 90, l.y, { tam: 9.5, ancho: UTIL - 90 });
    l.y -= 14;
  }
  l.seccion(`Asistentes (${d.asistentes.length})`);
  l.y -= 6;
  const filas = d.asistentes.map((a, i) => ({
    celdas: [String(i + 1), a.nombre, a.documento, a.cargo ?? '—', ''],
  }));
  // Filas en blanco para quien se sume en el momento (se registra después en la plataforma).
  for (let i = 0; i < 5; i += 1)
    filas.push({ celdas: [String(d.asistentes.length + i + 1), '', '', '', ''] });
  l.tabla(
    [
      { titulo: 'N.°', ancho: 30 },
      { titulo: 'Apellidos y nombres', ancho: 190 },
      { titulo: 'Documento', ancho: 95 },
      { titulo: 'Cargo', ancho: 90 },
      { titulo: 'Firma', ancho: UTIL - 405 },
    ],
    filas,
  );
  l.y -= 30;
  l.reservar(60);
  l.pagina.drawLine({
    start: { x: MARGEN, y: l.y },
    end: { x: MARGEN + 200, y: l.y },
    thickness: 0.6,
    color: l.color(GRIS),
  });
  l.y -= 12;
  l.escribir(`Firma del responsable: ${c.responsable}`, MARGEN, l.y, { tam: 8.5, color: GRIS });
  l.escribir('Plataforma operada por NOVIT Learning', MARGEN, MARGEN, { tam: 8, color: GRIS });
  return Buffer.from(await doc.save());
}

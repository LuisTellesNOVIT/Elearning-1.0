import fontkit from '@pdf-lib/fontkit';
import { documentoOculto, fechaCorta, marcaPorClave, textoDeMarca } from '@novit/reglas';
import { type PDFFont, type PDFImage, type PDFPage, PDFDocument, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { LOGOS_PDF } from '../../marcas/logos-pdf.js';
import { colorDeMarca } from '../../marcas/marca-documento.js';
import { LOGO_FESEGUROS_BASE64, ROBOTO_400_BASE64, ROBOTO_700_BASE64 } from './recursos-pdf.js';

/**
 * PDF del certificado (RN-CER-01, RN-REP-03; diseño de la decisión #28, CP-CER-10): A4 horizontal con
 * la marca FeSeguros (#287DA1, Roboto) y el logo de la empresa; nombre completo, documento
 * parcialmente oculto, curso, horas, nota, emisión, vencimiento y código; QR a /verificar/{codigo}
 * en el dominio del portal; firma y cargo del firmante (de muestra, marcados «[MUESTRA]», hasta que
 * FeSeguros los entregue, #28) y al pie «Plataforma operada por NOVIT Learning».
 */

export interface LogoEmpresa {
  bytes: Uint8Array;
  tipo: 'png' | 'jpg';
}

export interface DatosPdfCertificado {
  codigo: string;
  trabajador: string;
  tipo_documento: string;
  nro_documento: string;
  curso: string;
  duracion_min: number;
  nota: number;
  emitido_en: Date;
  vence_en: Date;
  empresa: string;
  logo_empresa: LogoEmpresa | null;
  /** URL completa de la verificación pública: {portal}/verificar/{codigo}. */
  url_verificacion: string;
  /** `aseguradora.clave` (T-172 #625); sin ella, FeSeguros. */
  marca?: string | null;
}

/** A4 horizontal en puntos. */
export const A4_HORIZONTAL = { ancho: 841.89, alto: 595.28 } as const;

/** Textos fijos del certificado. El firmante y su cargo son de muestra (#28). */
export const TEXTOS_PDF = {
  titulo: 'CERTIFICADO',
  subtitulo: 'Escuela de Prevención FeSeguros',
  otorga: 'Se otorga el presente certificado a',
  motivo: 'por haber aprobado el curso',
  firmaMuestra: '[MUESTRA] Firma de muestra',
  cargoMuestra: '[MUESTRA] Cargo del firmante · FeSeguros',
  pie: 'Plataforma operada por NOVIT Learning',
  verificacion: 'Verifica este certificado en',
} as const;

const AZUL_FE = rgb(0x28 / 255, 0x7d / 255, 0xa1 / 255);
const TINTA_FE = rgb(0x1b / 255, 0x3a / 255, 0x4b / 255);
const GRIS_FE = rgb(0x5a / 255, 0x71 / 255, 0x84 / 255);
const TIPO_DOCUMENTO: Readonly<Record<string, string>> = {
  dni: 'DNI',
  ce: 'CE',
  pasaporte: 'Pasaporte',
};

const desdeBase64 = (b64: string): Uint8Array => Uint8Array.from(Buffer.from(b64, 'base64'));

/** «4 horas», «1.5 horas» (duracion_min, RN-CER-01). */
export function horasDelCurso(minutos: number): string {
  const horas = minutos / 60;
  const texto = Number.isInteger(horas) ? String(horas) : horas.toFixed(1);
  return `${texto} ${horas === 1 ? 'hora' : 'horas'}`;
}

/** Líneas de datos del certificado, en el orden en que se dibujan. Las pruebas leen el PDF con ellas. */
export function lineasDeDatos(d: DatosPdfCertificado): string[] {
  const tipo = TIPO_DOCUMENTO[d.tipo_documento] ?? d.tipo_documento.toUpperCase();
  return [
    `${tipo} ${documentoOculto(d.nro_documento)} · Duración: ${horasDelCurso(d.duracion_min)} · Nota: ${d.nota.toFixed(1)}`,
    `Emitido: ${fechaCorta(d.emitido_en)} · Vence: ${fechaCorta(d.vence_en)}`,
    `Código: ${d.codigo}`,
  ];
}

export async function componerPdfCertificado(d: DatosPdfCertificado): Promise<Uint8Array> {
  const marca = marcaPorClave(d.marca);
  const t = (x: string): string => textoDeMarca(x, marca);
  const AZUL = colorDeMarca(AZUL_FE, marca.clave);
  const TINTA = colorDeMarca(TINTA_FE, marca.clave);
  const GRIS = colorDeMarca(GRIS_FE, marca.clave);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const normal = await doc.embedFont(desdeBase64(ROBOTO_400_BASE64), { subset: true });
  const negrita = await doc.embedFont(desdeBase64(ROBOTO_700_BASE64), { subset: true });
  const logoFe = await doc.embedPng(desdeBase64(LOGOS_PDF[marca.clave] ?? LOGO_FESEGUROS_BASE64));
  const logoEmpresa = await incrustarLogo(doc, d.logo_empresa);

  doc.setTitle(`Certificado ${d.codigo}`);
  doc.setSubject(`${d.curso} · ${d.trabajador}`);
  doc.setAuthor(t('FeSeguros · Escuela de Prevención'));
  doc.setCreator('NOVIT Learning');
  doc.setProducer('NOVIT Learning');
  doc.setLanguage('es-PE');

  const { ancho, alto } = A4_HORIZONTAL;
  const p = doc.addPage([ancho, alto]);

  // Marco con la marca de la aseguradora.
  p.drawRectangle({ x: 0, y: alto - 14, width: ancho, height: 14, color: AZUL });
  p.drawRectangle({
    x: 24,
    y: 24,
    width: ancho - 48,
    height: alto - 62,
    borderColor: AZUL,
    borderWidth: 1.5,
  });

  // Logos: la aseguradora a la izquierda y la empresa a la derecha (o su nombre si no tiene logo).
  const altoLogo = 42;
  const escalaFe = altoLogo / logoFe.height;
  p.drawImage(logoFe, {
    x: 52,
    y: alto - 96,
    width: logoFe.width * escalaFe,
    height: altoLogo,
  });
  if (logoEmpresa !== null) {
    const escala = Math.min(altoLogo / logoEmpresa.height, 180 / logoEmpresa.width);
    const w = logoEmpresa.width * escala;
    p.drawImage(logoEmpresa, {
      x: ancho - 52 - w,
      y: alto - 96,
      width: w,
      height: logoEmpresa.height * escala,
    });
  } else {
    texto(p, d.empresa.toUpperCase(), negrita, 12, TINTA, { derecha: ancho - 52, y: alto - 80 });
  }

  centrado(p, TEXTOS_PDF.titulo, negrita, 34, AZUL, alto - 150);
  centrado(p, t(TEXTOS_PDF.subtitulo), normal, 13, GRIS, alto - 172);
  centrado(p, TEXTOS_PDF.otorga, normal, 13, TINTA, alto - 210);
  centrado(
    p,
    d.trabajador,
    negrita,
    ajustar(negrita, d.trabajador, 30, ancho - 160),
    TINTA,
    alto - 248,
  );
  centrado(p, TEXTOS_PDF.motivo, normal, 13, TINTA, alto - 280);
  centrado(p, d.curso, negrita, ajustar(negrita, d.curso, 22, ancho - 160), AZUL, alto - 312);
  const [datos, fechas, codigo] = lineasDeDatos(d) as [string, string, string];
  centrado(p, datos, normal, 12, TINTA, alto - 346);
  centrado(p, fechas, normal, 12, TINTA, alto - 366);
  centrado(p, codigo, negrita, 12, TINTA, alto - 386);

  // Firma de muestra (#28): trazo, línea y cargo, marcados «[MUESTRA]».
  p.drawSvgPath('M0 0 C 15 -25, 30 20, 45 -5 S 75 -20, 90 5 S 120 10, 140 -8', {
    x: 90,
    y: 118,
    borderColor: TINTA,
    borderWidth: 1.4,
  });
  p.drawLine({ start: { x: 70, y: 100 }, end: { x: 270, y: 100 }, thickness: 0.8, color: GRIS });
  texto(p, TEXTOS_PDF.firmaMuestra, negrita, 10, TINTA, { x: 70, y: 86 });
  texto(p, t(TEXTOS_PDF.cargoMuestra), normal, 9, GRIS, { x: 70, y: 72 });

  // QR de la verificación pública (RN-CER-01).
  const lado = 92;
  await dibujarQr(p, d.url_verificacion, ancho - 70 - lado, 62, lado, TINTA);
  texto(p, TEXTOS_PDF.verificacion, normal, 8, GRIS, { derecha: ancho - 70, y: 50 });
  texto(p, d.url_verificacion, normal, 8, TINTA, { derecha: ancho - 70, y: 40 });

  // RN-REP-03.
  centrado(p, TEXTOS_PDF.pie, normal, 9, GRIS, 32);

  return doc.save();
}

async function incrustarLogo(doc: PDFDocument, logo: LogoEmpresa | null): Promise<PDFImage | null> {
  if (logo === null) return null;
  try {
    return logo.tipo === 'png' ? await doc.embedPng(logo.bytes) : await doc.embedJpg(logo.bytes);
  } catch {
    // Un logo dañado no impide emitir el certificado: se muestra el nombre de la empresa.
    return null;
  }
}

/** Tamaño de letra que hace caber el texto en `maximo` puntos (desde `tamano`, mínimo 12). */
function ajustar(fuente: PDFFont, t: string, tamano: number, maximo: number): number {
  let tam = tamano;
  while (tam > 12 && fuente.widthOfTextAtSize(t, tam) > maximo) tam -= 1;
  return tam;
}

function centrado(
  p: PDFPage,
  t: string,
  fuente: PDFFont,
  tamano: number,
  color: ReturnType<typeof rgb>,
  y: number,
): void {
  const w = fuente.widthOfTextAtSize(t, tamano);
  p.drawText(t, { x: (A4_HORIZONTAL.ancho - w) / 2, y, size: tamano, font: fuente, color });
}

function texto(
  p: PDFPage,
  t: string,
  fuente: PDFFont,
  tamano: number,
  color: ReturnType<typeof rgb>,
  pos: { x: number; y: number } | { derecha: number; y: number },
): void {
  const x = 'x' in pos ? pos.x : pos.derecha - fuente.widthOfTextAtSize(t, tamano);
  p.drawText(t, { x, y: pos.y, size: tamano, font: fuente, color });
}

/** QR vectorial: un cuadrado por módulo oscuro, con 2 módulos de margen blanco. */
async function dibujarQr(
  p: PDFPage,
  url: string,
  x: number,
  y: number,
  lado: number,
  color: ReturnType<typeof rgb>,
) {
  const qr = await Promise.resolve(QRCode.create(url, { errorCorrectionLevel: 'M' }));
  const n = qr.modules.size;
  const modulo = lado / (n + 4);
  p.drawRectangle({ x, y, width: lado, height: lado, color: rgb(1, 1, 1) });
  for (let fila = 0; fila < n; fila++) {
    for (let col = 0; col < n; col++) {
      if (!qr.modules.get(fila, col)) continue;
      p.drawRectangle({
        x: x + (col + 2) * modulo,
        y: y + lado - (fila + 3) * modulo,
        width: modulo,
        height: modulo,
        color,
      });
    }
  }
}

import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import {
  CLAVE_MARCA_PREDETERMINADA,
  marcaPorClave,
  textoDeMarca,
  urlCortaEnlace,
} from '@novit/reglas';
import { hexARgb } from '../../marcas/marca-documento.js';
import type { AlmacenArchivos } from '../../infraestructura/archivos/almacen-archivos.js';

/**
 * QR y afiche del enlace de activación de la empresa (RN-ACT-02, RN-ACT-16, decisión #35). El enlace
 * es permanente: el QR se genera una vez al crearlo y se guarda en el almacenamiento privado
 * (enlace_activacion.qr_png_key). El afiche A4 es una versión simple con el QR, el enlace corto y
 * los pasos; su diseño final llega con el Kit de arranque del panel de la empresa (HU-A14 #78).
 */
export const claveQr = (codigo: string): string => `activacion/${codigo}/qr.png`;
export const claveAfiche = (codigo: string): string => `activacion/${codigo}/afiche.pdf`;

export async function qrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { type: 'png', width: 600, margin: 2, errorCorrectionLevel: 'M' });
}

export async function qrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
}

/** Afiche A4 con el QR, el enlace corto y los pasos de la activación. */
export async function aficheA4(d: {
  razonSocial: string;
  codigo: string;
  png: Uint8Array;
  /** `aseguradora.clave` (T-178 #634); sin ella, FeSeguros. */
  marca?: string | null;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Activa tu cuenta · ${d.razonSocial}`);
  pdf.setLanguage('es-PE');
  const pagina = pdf.addPage([595.28, 841.89]);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const m = marcaPorClave(d.marca);
  const azul =
    m.clave === CLAVE_MARCA_PREDETERMINADA
      ? rgb(0.04, 0.23, 0.45)
      : hexARgb(m.colores.primario);
  const { width } = pagina.getSize();
  const centrado = (texto: string, y: number, tam: number, fuente = normal) => {
    const ancho = fuente.widthOfTextAtSize(texto, tam);
    pagina.drawText(texto, { x: (width - ancho) / 2, y, size: tam, font: fuente, color: azul });
  };
  // Helvetica estándar cubre Latin-1: tildes y eñes del español se dibujan.
  centrado(textoDeMarca('Escuela de Prevención FeSeguros', m), 770, 16, negrita);
  centrado('Activa tu cuenta y empieza tu capacitación', 730, 22, negrita);
  centrado(d.razonSocial, 700, 14);
  const qr = await pdf.embedPng(d.png);
  const lado = 300;
  pagina.drawImage(qr, { x: (width - lado) / 2, y: 370, width: lado, height: lado });
  centrado(`Escanea el QR o entra a ${urlCortaEnlace(d.codigo, d.marca)}`, 330, 14, negrita);
  const pasos = [
    '1. Escribe tu DNI y tu segundo apellido.',
    '2. Ingresa tu correo y el código de 6 dígitos que te llega.',
    '3. Crea tu PIN de 6 dígitos para entrar siempre.',
  ];
  pasos.forEach((p, i) => {
    centrado(p, 280 - i * 24, 13);
  });
  centrado(`Código de tu empresa: ${d.codigo}`, 180, 12);
  centrado('Plataforma operada por NOVIT Learning', 60, 10);
  return pdf.save();
}

/** Genera y guarda el QR y el afiche del enlace. Devuelve la clave del QR (qr_png_key). */
export async function guardarQrYAfiche(
  almacen: AlmacenArchivos,
  d: { codigo: string; url: string; razonSocial: string; marca: string },
): Promise<string> {
  const png = await qrPng(d.url);
  await almacen.guardar(claveQr(d.codigo), png, 'image/png');
  await almacen.guardar(
    claveAfiche(d.codigo),
    await aficheA4({ razonSocial: d.razonSocial, codigo: d.codigo, png, marca: d.marca }),
    'application/pdf',
  );
  return claveQr(d.codigo);
}

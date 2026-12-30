import {
  correoAyudaDe,
  marcaPorClave,
  mensajeKit,
  textoDeMarca,
  urlCortaEnlace,
} from '@novit/reglas';
import type { rgb } from 'pdf-lib';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { logoDePdf } from '../../marcas/logos-pdf.js';
import { LOGO_FESEGUROS_PNG_BASE64 } from '../../reportes/marca-pdf.js';
import {
  AZUL,
  BLANCO,
  GRIS,
  Lienzo,
  MARGEN,
  TINTA,
  UTIL,
} from '../../reportes/pdf-reporte-avance.js';

/**
 * Kit de arranque en PDF (RN-ACT-16, HU-A14 #78), como «Kit de Arranque» del prototipo:
 * página 1, el afiche A4 para pegar en obra con el QR de la empresa; página 2, la guía para el
 * responsable con el mensaje para el grupo de WhatsApp de la obra (lo reenvía él desde su propio
 * WhatsApp: la plataforma no envía nada por WhatsApp, RN-ACT-06).
 */
export async function pdfKitArranque(d: {
  empresa: string;
  codigo: string;
  poliza: string | null;
  trabajadores: number;
  curso: string | null;
  enlace: string;
  qrPng: Uint8Array;
  /** `aseguradora.clave` (T-178 #634). */
  marca?: string | null;
}): Promise<{ contenido: Buffer; textos: string[] }> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Kit de arranque · ${d.empresa}`);
  doc.setLanguage('es-PE');
  doc.setAuthor('NOVIT Learning');
  doc.setCreator(textoDeMarca('Escuela de Prevención FeSeguros', marcaPorClave(d.marca)));
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await logoDePdf(doc, d.marca, LOGO_FESEGUROS_PNG_BASE64);
  const qr = await doc.embedPng(d.qrPng);
  const l = new Lienzo(doc, normal, negrita, d.marca);
  const ancho = l.pagina.getWidth();
  const centrado = (
    t: string,
    tam: number,
    opciones: { negrita?: boolean; color?: ReturnType<typeof rgb> } = {},
  ) => {
    l.escribir(t, (ancho - l.ancho(t, tam, opciones.negrita)) / 2, l.y, { tam, ...opciones });
    l.y -= tam + 8;
  };

  // ── Página 1: afiche ────────────────────────────────────────────────────────
  const banda = 150;
  l.pagina.drawRectangle({
    x: 0,
    y: l.y + MARGEN - banda,
    width: ancho,
    height: banda,
    color: l.color(AZUL),
  });
  l.y -= 22;
  centrado('ESCUELA DE PREVENCIÓN', 10, { negrita: true, color: BLANCO });
  centrado(`TRABAJADORES DE ${d.empresa.toUpperCase()}`, 10, { color: BLANCO });
  centrado('Tu capacitación de seguridad ya está lista', 20, { negrita: true, color: BLANCO });
  centrado(
    'Tu empresa te inscribió con tu SCTR. Actívala gratis desde tu celular en menos de un minuto.',
    9.5,
    {
      color: BLANCO,
    },
  );
  l.y -= 40;
  const lado = 230;
  l.pagina.drawImage(qr, { x: (ancho - lado) / 2, y: l.y - lado, width: lado, height: lado });
  l.y -= lado + 18;
  centrado('Escanea con la cámara', 11, { negrita: true });
  l.y -= 8;
  const pasos: [string, string][] = [
    ['1  Escanea el QR', 'Con la cámara de tu celular.'],
    ['2  Escribe tu DNI', 'Confirma tu segundo apellido y tu correo.'],
    ['3  Crea tu PIN y empieza', 'Desde ahí entras siempre con DNI + PIN.'],
  ];
  for (const [titulo, texto] of pasos) {
    centrado(titulo, 12, { negrita: true });
    centrado(texto, 9.5, { color: GRIS });
  }
  l.y -= 10;
  centrado('¿SIN CÁMARA? ENTRA A', 9, { negrita: true, color: GRIS });
  centrado(urlCortaEnlace(d.codigo, d.marca), 15, { negrita: true, color: AZUL });
  const ayuda = correoAyudaDe(d.marca);
  centrado(ayuda === null ? 'AYUDA' : 'AYUDA POR CORREO', 9, { negrita: true, color: GRIS });
  centrado(ayuda ?? 'Pregunta a la persona encargada en tu empresa', 11);
  l.y -= 6;
  centrado('Gratis para ti · Certificado al aprobar · Avanza a tu ritmo, en obra o en casa', 9.5);
  centrado('¿Sin celular o sin correo? Pide a tu supervisor la charla de capacitación.', 9.5, {
    color: GRIS,
  });
  const pie = `Kit de arranque · ${d.empresa}${d.poliza === null ? '' : ` · Póliza SCTR ${d.poliza}`}`;
  l.escribir(pie, (ancho - l.ancho(pie, 8)) / 2, MARGEN, { tam: 8, color: GRIS });

  // ── Página 2: guía para el responsable ──────────────────────────────────────
  l.nuevaPagina();
  const logoAlto = 26;
  logo.dibujar(l.pagina, {
    x: MARGEN,
    y: l.y - logoAlto,
    width: (logo.width / logo.height) * logoAlto,
    height: logoAlto,
  });
  l.textos.push(l.marca.nombre);
  l.y -= logoAlto + 24;
  l.escribir('KIT DE ARRANQUE · PARA EL RESPONSABLE DE LA EMPRESA', MARGEN, l.y, {
    tam: 9,
    negrita: true,
    color: AZUL,
  });
  l.y -= 22;
  l.escribir(
    `Tus ${d.trabajadores} trabajadores ya están inscritos. Solo falta que se activen.`,
    MARGEN,
    l.y,
    { tam: 14, negrita: true, ancho: UTIL },
  );
  l.y -= 18;
  l.parrafo(
    'Al emitir tu póliza SCTR inscribimos a los trabajadores de tu planilla con su DNI y nombre. No tienes que cargar correos ni celulares: cada trabajador se activa solo. Te pedimos tres cosas, que toman 5 minutos.',
    MARGEN,
    UTIL,
    9.5,
  );
  l.seccion('1. Reenvía este mensaje al grupo de WhatsApp de tu obra');
  l.y -= 8;
  // Sin emojis en el PDF: Helvetica (WinAnsi) no los tiene. El panel los muestra al copiar.
  const sinEmojis = mensajeKit({
    empresa: d.empresa,
    enlace: d.enlace,
    curso: d.curso,
    marca: d.marca,
  })
    .replace(/(\d)\uFE0F?\u20E3/gu, '$1.')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .trim();
  for (const linea of sinEmojis.split('\n')) {
    if (linea.trim() === '') l.y -= 6;
    else l.parrafo(linea.trim(), MARGEN + 10, UTIL - 20, 9.5, TINTA);
  }
  l.y -= 4;
  l.parrafo(
    'Este mismo mensaje te llega por correo al emitirse la póliza, listo para copiar y reenviar. También está en tu panel, en Activación → Kit de arranque.',
    MARGEN,
    UTIL,
    8.5,
    GRIS,
  );
  l.seccion('2. Imprime y pega el afiche');
  l.y -= 8;
  l.parrafo(
    'Pega la página 1 en la caseta, el comedor o el vestuario. El QR también va impreso en la constancia SCTR que entregas para ingresar a obra.',
    MARGEN,
    UTIL,
    9.5,
  );
  l.seccion('3. Revisa el avance y aprueba nuevos ingresos');
  l.y -= 8;
  for (const [titulo, texto] of [
    ['Panel de activación', 'Ves quién se activó, quién no y quién ya terminó sus cursos.'],
    [
      'Solicitudes de acceso',
      'Si alguien no está en la planilla, te llega un correo para aprobarlo o rechazarlo. Si lo apruebas, FeSeguros te ayuda a incluirlo en tu SCTR.',
    ],
    [
      'Modo charla',
      'Para quien no tiene celular: tu supervisor proyecta el curso y registra la asistencia por DNI.',
    ],
    [
      'Recordatorios',
      'Cada lunes recibes el avance por correo con el mensaje listo para reenviar a los que faltan.',
    ],
  ] as const) {
    l.escribir(titulo, MARGEN, l.y, { tam: 9.5, negrita: true });
    l.y -= 13;
    l.parrafo(texto, MARGEN, UTIL, 9, GRIS);
    l.y -= 4;
  }
  l.y -= 6;
  l.parrafo(
    'Tu beneficio: Reporte de cumplimiento SST para SUNAFIL. Cuando el 80 % de tus trabajadores esté activado, recibes el sello «Capacitación SST al día» y descargas el registro de capacitaciones listo para una inspección.',
    MARGEN,
    UTIL,
    9.5,
  );
  const pie2 = 'FeSeguros · Escuela de Prevención · Plataforma operada por NOVIT Learning';
  l.escribir(pie2, (ancho - l.ancho(pie2, 8)) / 2, MARGEN, { tam: 8, color: GRIS });
  return { contenido: Buffer.from(await doc.save()), textos: l.textos };
}

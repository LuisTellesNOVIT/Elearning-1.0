import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  A4_HORIZONTAL,
  componerPdfCertificado,
  type DatosPdfCertificado,
  horasDelCurso,
  lineasDeDatos,
  TEXTOS_PDF,
} from './pdf-certificado.js';
import { LOGO_FESEGUROS_BASE64, ROBOTO_400_BASE64, ROBOTO_700_BASE64 } from './recursos-pdf.js';

const requerir = createRequire(import.meta.url);

/** Texto y tamaño de la primera página, leídos con pdf.js. */
export async function leerPdf(
  bytes: Uint8Array,
): Promise<{ texto: string; ancho: number; alto: number; paginas: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pagina = await doc.getPage(1);
  const contenido = await pagina.getTextContent();
  const texto = contenido.items.map((i) => ('str' in i ? i.str : '')).join('\n');
  const [, , ancho, alto] = pagina.view as [number, number, number, number];
  return { texto, ancho, alto, paginas: doc.numPages };
}

const DATOS: DatosPdfCertificado = {
  codigo: 'FS-EPP-2026-7KQ2M9XA',
  trabajador: 'Norma Quispe Ñahui',
  tipo_documento: 'dni',
  nro_documento: '45392423',
  curso: 'Uso correcto de EPP',
  duracion_min: 90,
  nota: 16,
  emitido_en: new Date('2026-12-10T00:00:00Z'),
  vence_en: new Date('2027-12-10T00:00:00Z'),
  empresa: 'Empresa Andina S.A.C.',
  logo_empresa: null,
  url_verificacion: 'https://escuela.fesegurosperu.com/verificar/FS-EPP-2026-7KQ2M9XA',
};

// pdf.js tarda en cargarse cuando corren todas las pruebas a la vez.
vi.setConfig({ testTimeout: 60_000 });

describe('RN-CER-01 · PDF del certificado (CP-CER-10, decisión #28)', () => {
  it('CP-CER-10: A4 horizontal con nombre, documento oculto, curso, horas, nota, fechas, código y pie', async () => {
    const pdf = await leerPdf(await componerPdfCertificado(DATOS));
    expect(pdf.paginas).toBe(1);
    expect(pdf.ancho).toBeCloseTo(A4_HORIZONTAL.ancho, 1);
    expect(pdf.alto).toBeCloseTo(A4_HORIZONTAL.alto, 1);
    for (const t of [
      'Norma Quispe Ñahui',
      'Uso correcto de EPP',
      'DNI *****423 · Duración: 1.5 horas · Nota: 16.0',
      'Emitido: 10/12/2026 · Vence: 10/12/2027',
      'Código: FS-EPP-2026-7KQ2M9XA',
      TEXTOS_PDF.pie,
      TEXTOS_PDF.firmaMuestra,
      DATOS.url_verificacion,
      'EMPRESA ANDINA S.A.C.',
    ]) {
      expect(pdf.texto).toContain(t);
    }
    // RN-CER-01: nunca el documento completo.
    expect(pdf.texto).not.toContain('45392423');
  });

  it('CP-CER-10: con logo propio de la empresa lo dibuja en lugar del nombre', async () => {
    const logo = {
      bytes: Uint8Array.from(Buffer.from(LOGO_FESEGUROS_BASE64, 'base64')),
      tipo: 'png' as const,
    };
    const pdf = await leerPdf(await componerPdfCertificado({ ...DATOS, logo_empresa: logo }));
    expect(pdf.texto).not.toContain('EMPRESA ANDINA S.A.C.');
    // Un logo dañado no impide el certificado.
    const danado = await leerPdf(
      await componerPdfCertificado({
        ...DATOS,
        logo_empresa: { bytes: Uint8Array.from([1, 2, 3]), tipo: 'png' },
      }),
    );
    expect(danado.texto).toContain('EMPRESA ANDINA S.A.C.');
  });

  it('RN-CER-01: horas a partir de duracion_min', () => {
    expect(horasDelCurso(60)).toBe('1 hora');
    expect(horasDelCurso(240)).toBe('4 horas');
    expect(horasDelCurso(90)).toBe('1.5 horas');
    expect(lineasDeDatos({ ...DATOS, tipo_documento: 'ce', nro_documento: 'X1234567' })[0]).toMatch(
      /^CE \*{5}567 /,
    );
  });

  it('los recursos embebidos coinciden con Roboto y el logo de FeSeguros', () => {
    const b64 = (ruta: string) => readFileSync(ruta).toString('base64');
    expect(ROBOTO_400_BASE64).toBe(
      b64(requerir.resolve('@fontsource/roboto/files/roboto-latin-400-normal.woff')),
    );
    expect(ROBOTO_700_BASE64).toBe(
      b64(requerir.resolve('@fontsource/roboto/files/roboto-latin-700-normal.woff')),
    );
    expect(LOGO_FESEGUROS_BASE64).toBe(
      b64(
        fileURLToPath(new URL('../../../../web/public/marca/feseguros-logo.png', import.meta.url)),
      ),
    );
  });
});

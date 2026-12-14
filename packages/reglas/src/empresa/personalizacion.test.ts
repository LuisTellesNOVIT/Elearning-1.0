import { describe, expect, it } from 'vitest';
import {
  MENSAJES_EMPRESA,
  MENSAJES_LOGO,
  validarConfiguracionEmpresa,
  validarLogoContenido,
  validarLogoDeclarado,
} from './personalizacion.js';

/** Cabecera PNG con las dimensiones pedidas; `relleno` agrega bytes para llegar a un peso. */
function png(ancho: number, alto: number, relleno = 0): Uint8Array {
  const b = new Uint8Array(33 + relleno);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const v = new DataView(b.buffer);
  v.setUint32(8, 13);
  b.set(
    Array.from('IHDR', (c) => c.charCodeAt(0)),
    12,
  );
  v.setUint32(16, ancho);
  v.setUint32(20, alto);
  return b;
}

const texto = (s: string) => new TextEncoder().encode(s);
const errores = (r: ReturnType<typeof validarConfiguracionEmpresa>) =>
  r.ok ? [] : r.errores.map((e) => [e.campo, e.mensaje]);

describe('RN-ORG-06 · Parámetros de la empresa (CP-ORG-07)', () => {
  it.each([10.9, 20.1, 14.55, Number.NaN, '15'])(
    'CP-ORG-07: nota mínima %s responde el error',
    (n) => {
      expect(errores(validarConfiguracionEmpresa({ nota_minima: n }))).toEqual([
        ['nota_minima', MENSAJES_EMPRESA.notaMinima],
      ]);
    },
  );

  it.each([5, 37, 12.5, null])('CP-ORG-07: vigencia %s meses responde el error', (n) => {
    expect(errores(validarConfiguracionEmpresa({ vigencia_certificado_meses: n }))).toEqual([
      ['vigencia_certificado_meses', MENSAJES_EMPRESA.vigencia],
    ]);
  });

  it.each([6, 91, 30.5])('CP-ORG-07: alerta de %s días responde el error', (n) => {
    expect(errores(validarConfiguracionEmpresa({ alerta_vencimiento_dias: n }))).toEqual([
      ['alerta_vencimiento_dias', MENSAJES_EMPRESA.alerta],
    ]);
  });

  it('CP-ORG-07: los límites se aceptan (11.0 y 20.0, 6 y 36, 7 y 90)', () => {
    for (const [nota, vigencia, alerta] of [
      [11, 6, 7],
      [20, 36, 90],
    ] as const) {
      expect(
        validarConfiguracionEmpresa({
          nota_minima: nota,
          vigencia_certificado_meses: vigencia,
          alerta_vencimiento_dias: alerta,
        }),
      ).toEqual({
        ok: true,
        cambios: {
          nota_minima: nota,
          vigencia_certificado_meses: vigencia,
          alerta_vencimiento_dias: alerta,
        },
      });
    }
  });

  it('RN-ORG-06: con un campo fuera de rango no se cambia ninguno y se informan todos', () => {
    const r = validarConfiguracionEmpresa({
      nota_minima: 15.5,
      vigencia_certificado_meses: 40,
      alerta_vencimiento_dias: 3,
    });
    expect(r.ok).toBe(false);
    expect(errores(r).map(([c]) => c)).toEqual([
      'vigencia_certificado_meses',
      'alerta_vencimiento_dias',
    ]);
  });

  it('RN-ORG-06: solo valida los campos que llegan', () => {
    expect(validarConfiguracionEmpresa({})).toEqual({ ok: true, cambios: {} });
    expect(validarConfiguracionEmpresa({ nota_minima: 15.5 })).toEqual({
      ok: true,
      cambios: { nota_minima: 15.5 },
    });
  });
});

describe('RN-ORG-07 · Nombre del portal (CP-ORG-09)', () => {
  it('CP-ORG-09: 60 caracteres se guardan; 61 responden el error', () => {
    const sesenta = 'Á'.repeat(60);
    expect(validarConfiguracionEmpresa({ nombre_portal: sesenta })).toEqual({
      ok: true,
      cambios: { nombre_portal: sesenta },
    });
    expect(errores(validarConfiguracionEmpresa({ nombre_portal: `${sesenta}a` }))).toEqual([
      ['nombre_portal', MENSAJES_EMPRESA.nombrePortal],
    ]);
  });

  it('CP-ORG-09: vacío o nulo queda nulo (se muestra la razón social); se quitan los espacios', () => {
    for (const nombre of ['', '   ', null]) {
      expect(validarConfiguracionEmpresa({ nombre_portal: nombre })).toEqual({
        ok: true,
        cambios: { nombre_portal: null },
      });
    }
    expect(validarConfiguracionEmpresa({ nombre_portal: '  Andina Segura  ' })).toEqual({
      ok: true,
      cambios: { nombre_portal: 'Andina Segura' },
    });
  });

  it('RN-ORG-07: un nombre que no es texto responde el error', () => {
    expect(errores(validarConfiguracionEmpresa({ nombre_portal: 12 }))).toEqual([
      ['nombre_portal', MENSAJES_EMPRESA.nombrePortalTexto],
    ]);
  });
});

describe('RN-ORG-07 · Logo de la empresa (P-117, CP-ORG-13)', () => {
  it('CP-ORG-13: al pedir la subida, un SVG o un GIF responden «Sube un PNG, JPG o WebP.»', () => {
    for (const mime of ['image/svg+xml', 'image/gif', 'application/pdf']) {
      expect(validarLogoDeclarado({ mime, bytes: 2000 })).toEqual({
        ok: false,
        error: { regla: 'RN-ORG-07', codigo: 'VALIDACION', mensaje: MENSAJES_LOGO.formato },
      });
    }
  });

  it('CP-ORG-13: un PNG de 1.2 MB responde 422 «El logo debe pesar hasta 1 MB.»', () => {
    const r = validarLogoDeclarado({ mime: 'image/png', bytes: Math.round(1.2 * 1024 * 1024) });
    expect(r).toEqual({
      ok: false,
      error: { regla: 'RN-ORG-07', codigo: 'VALIDACION', mensaje: MENSAJES_LOGO.tamano },
    });
    expect(validarLogoDeclarado({ mime: ' IMAGE/PNG ', bytes: 1024 * 1024 })).toEqual({
      ok: true,
      valor: 'image/png',
    });
  });

  it('CP-ORG-13: un PNG de 40 × 40 px responde el error de dimensiones; 64 y 2,000 se aceptan', () => {
    expect(validarLogoContenido(png(40, 40))).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_LOGO.dimensiones },
    });
    expect(validarLogoContenido(png(2001, 300))).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_LOGO.dimensiones },
    });
    expect(validarLogoContenido(png(64, 2000))).toEqual({
      ok: true,
      valor: { mime: 'image/png', ancho: 64, alto: 2000 },
    });
  });

  it('CP-ORG-13: un .png que en realidad es un PDF o un SVG no es un PNG, JPG ni WebP', () => {
    for (const contenido of [
      texto('%PDF-1.7\n1 0 obj'),
      texto('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    ]) {
      expect(validarLogoContenido(contenido, 'image/png')).toMatchObject({
        ok: false,
        error: { mensaje: MENSAJES_LOGO.formato },
      });
    }
  });

  it('CP-ORG-13: el tipo real debe coincidir con el declarado; un PNG de 300 × 120 y 200 KB se acepta', () => {
    expect(validarLogoContenido(png(300, 120), 'image/jpeg')).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_LOGO.formato },
    });
    expect(validarLogoContenido(png(300, 120, 200 * 1024), 'image/png')).toEqual({
      ok: true,
      valor: { mime: 'image/png', ancho: 300, alto: 120 },
    });
  });

  it('RN-ORG-07: el archivo subido que pasa de 1 MB responde el error de peso', () => {
    expect(validarLogoContenido(png(300, 120, 1024 * 1024))).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_LOGO.tamano },
    });
  });
});

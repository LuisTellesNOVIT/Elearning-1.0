import { describe, expect, it } from 'vitest';
import {
  ContenidoMuestraNoPermitido,
  contenidoMuestraPermitido,
  MENSAJE_CONTENIDO_MUESTRA,
  textosDeMuestra,
  verificarPublicacionSinMuestra,
} from './contenido-muestra.js';

// Decisión #24 (#164): el contenido marcado «[MUESTRA]» nunca se publica en producción.

describe('Contenido de muestra (#24)', () => {
  it('por defecto se permite en local y en pruebas, y no en producción', () => {
    expect(contenidoMuestraPermitido({ APP_ENTORNO: 'local' })).toBe(true);
    expect(contenidoMuestraPermitido({ APP_ENTORNO: 'pruebas' })).toBe(true);
    expect(contenidoMuestraPermitido({ APP_ENTORNO: 'produccion' })).toBe(false);
    expect(contenidoMuestraPermitido({ APP_ENTORNO: 'pruebas', VERCEL_ENV: 'production' })).toBe(
      false,
    );
  });

  it('CONTENIDO_MUESTRA_PERMITIDO=false lo bloquea en cualquier entorno', () => {
    expect(
      contenidoMuestraPermitido({ APP_ENTORNO: 'local', CONTENIDO_MUESTRA_PERMITIDO: 'false' }),
    ).toBe(false);
    expect(
      contenidoMuestraPermitido({
        APP_ENTORNO: 'produccion',
        CONTENIDO_MUESTRA_PERMITIDO: 'false',
      }),
    ).toBe(false);
  });

  it('no se puede activar en producción ni con un valor desconocido', () => {
    expect(() =>
      contenidoMuestraPermitido({ APP_ENTORNO: 'produccion', CONTENIDO_MUESTRA_PERMITIDO: 'true' }),
    ).toThrow(/no se admite en producción/);
    expect(() =>
      contenidoMuestraPermitido({ VERCEL_ENV: 'production', CONTENIDO_MUESTRA_PERMITIDO: 'TRUE' }),
    ).toThrow(/no se admite en producción/);
    expect(() =>
      contenidoMuestraPermitido({ APP_ENTORNO: 'local', CONTENIDO_MUESTRA_PERMITIDO: 'si' }),
    ).toThrow(/true o false/);
  });

  it('detecta la marca sin distinguir mayúsculas', () => {
    expect(
      textosDeMuestra([
        'Uso correcto de EPP',
        '[MUESTRA] Video: Qué es el EPP',
        '[muestra] PDF',
        null,
      ]),
    ).toEqual(['[MUESTRA] Video: Qué es el EPP', '[muestra] PDF']);
  });

  it('impide publicar en producción un curso con contenido marcado, y permite el contenido real', () => {
    const produccion = { APP_ENTORNO: 'produccion' };
    expect(() => {
      verificarPublicacionSinMuestra(produccion, ['Trabajos en altura', '[MUESTRA] Banco']);
    }).toThrow(ContenidoMuestraNoPermitido);
    expect(() => {
      verificarPublicacionSinMuestra(produccion, ['[MUESTRA] x']);
    }).toThrow(MENSAJE_CONTENIDO_MUESTRA);
    expect(() => {
      verificarPublicacionSinMuestra(produccion, ['Trabajos en altura']);
    }).not.toThrow();
    expect(() => {
      verificarPublicacionSinMuestra({ APP_ENTORNO: 'pruebas' }, ['[MUESTRA] x']);
    }).not.toThrow();
  });
});

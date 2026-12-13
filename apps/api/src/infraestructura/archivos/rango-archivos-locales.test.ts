import { describe, expect, it } from 'vitest';
import { rangoPedido } from './archivos-locales.controller.js';

// HU-T05 (#65): el video local se sirve por rangos para retroceder y retomar (RN-PRO-04, RN-PRO-06).
describe('rangos de bytes del almacenamiento local', () => {
  it('entiende «a-b», «a-» y «-n»', () => {
    expect(rangoPedido('bytes=0-99', 1000)).toEqual({ desde: 0, hasta: 99 });
    expect(rangoPedido('bytes=900-', 1000)).toEqual({ desde: 900, hasta: 999 });
    expect(rangoPedido('bytes=-100', 1000)).toEqual({ desde: 900, hasta: 999 });
    expect(rangoPedido('bytes=500-5000', 1000)).toEqual({ desde: 500, hasta: 999 });
  });

  it('sin cabecera o con otro formato entrega el archivo completo', () => {
    expect(rangoPedido(undefined, 1000)).toBeNull();
    expect(rangoPedido('bytes=0-1,5-9', 1000)).toBeNull();
    expect(rangoPedido('items=0-1', 1000)).toBeNull();
  });

  it('un rango fuera del archivo es inválido (416)', () => {
    expect(rangoPedido('bytes=1000-', 1000)).toBe('invalido');
    expect(rangoPedido('bytes=50-10', 1000)).toBe('invalido');
  });
});

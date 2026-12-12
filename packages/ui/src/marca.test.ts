import { describe, expect, it } from 'vitest';
import { marca, variablesCss } from './index.js';

describe('Marca FeSeguros', () => {
  it('usa el azul primario del prototipo', () => {
    expect(marca.colores.primario).toBe('#287DA1');
  });

  it('genera una variable CSS por cada color y la fuente', () => {
    const css = variablesCss();
    expect(css).toContain('--color-primario: #287DA1;');
    expect(css.split('\n')).toHaveLength(Object.keys(marca.colores).length + 1);
  });
});

import { describe, expect, it } from 'vitest';
import {
  combinacionesDeTexto,
  combinacionesNoTextuales,
  contraste,
  inicialesEmpresa,
  marca,
  nombreVisibleEmpresa,
  variablesCss,
} from './index.js';

describe('Marca FeSeguros (T-09 #56)', () => {
  it('usa el azul FeSeguros #287DA1 y la letra Roboto', () => {
    expect(marca.colores.primario).toBe('#287DA1');
    expect(marca.tipografia.familia.startsWith("'Roboto'")).toBe(true);
    expect(marca.nombrePortal).toBe('Escuela de Prevención');
  });

  it('genera una variable CSS por cada color y la fuente', () => {
    const css = variablesCss();
    expect(css).toContain('--color-primario: #287DA1;');
    expect(css).toContain('--color-primario-oscuro: #1F6283;');
    expect(css).toContain("--fuente-base: 'Roboto'");
    const total =
      Object.keys(marca.colores).length +
      // Los canales de noche y primario, para usarlos con transparencia (T-173).
      2 +
      1 +
      Object.keys(marca.tipografia.tamanos).length +
      Object.keys(marca.radios).length +
      Object.keys(marca.sombras).length +
      Object.keys(marca.espacios).length;
    expect(css.split('\n')).toHaveLength(total);
  });

  it('T-92 (#470): trae la escala del azul FeSeguros, radios de 10 a 20 px y espaciado de 4/8', () => {
    expect(marca.colores).toMatchObject({
      noche: '#0B2A3A',
      profundo: '#123F55',
      primario: '#287DA1',
      claro: '#AED4E6',
      velo: '#EEF6FA',
    });
    const css = variablesCss();
    expect(css).toContain('--color-noche: #0B2A3A;');
    expect(css).toContain('--radio-m: 12px;');
    expect(css).toContain('--radio-xl: 20px;');
    expect(css).toContain('--espacio-2: 8px;');
    expect(css).toContain('--sombra-suave:');
    expect(css).toContain('--texto-titulo:');
    for (const radio of Object.values(marca.radios)) {
      const px = Number.parseInt(radio, 10);
      expect(px).toBeGreaterThanOrEqual(10);
      expect(px).toBeLessThanOrEqual(20);
    }
    for (const espacio of Object.values(marca.espacios)) {
      expect(Number.parseInt(espacio, 10) % 4).toBe(0);
    }
  });

  it('RN-ORG-07: variablesCss acepta la marca de otra aseguradora con su propio azul', () => {
    const otra = { ...marca, colores: { ...marca.colores, primario: '#005B96' } };
    const css = variablesCss(otra as unknown as typeof marca);
    expect(css).toContain('--color-primario: #005B96;');
    expect(css).toContain('--rgb-primario: 0 91 150;');
  });

  it('T-173 (#626): los canales de FeSeguros son los que estaban fijos en el CSS', () => {
    const css = variablesCss();
    expect(css).toContain('--rgb-noche: 11 42 58;');
    expect(css).toContain('--rgb-primario: 40 125 161;');
  });
});

describe('Contraste WCAG 2.1 AA', () => {
  it('calcula la relación de contraste de WCAG', () => {
    expect(contraste('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contraste('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    expect(contraste('#287DA1', '#FFFFFF')).toBeCloseTo(4.63, 2);
  });

  it('rechaza un color que no es hexadecimal de 6 dígitos', () => {
    expect(() => contraste('azul', '#FFFFFF')).toThrow('Color no válido');
  });

  it('B1 (#185): el ítem activo y la etiqueta informativa usan el azul oscuro sobre el velo', () => {
    expect(
      contraste(marca.colores.primarioOscuro, marca.colores.fondoResaltado),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each(combinacionesDeTexto)('texto %s sobre %s llega a 4.5:1 (%s)', (texto, fondo) => {
    expect(contraste(marca.colores[texto], marca.colores[fondo])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(combinacionesNoTextuales)('%s sobre %s llega a 3:1 (%s)', (primerPlano, fondo) => {
    expect(contraste(marca.colores[primerPlano], marca.colores[fondo])).toBeGreaterThanOrEqual(3);
  });
});

describe('RN-ORG-07 · Nombre visible del portal de la empresa', () => {
  it('RN-ORG-07: usa empresa.nombre_portal cuando está definido', () => {
    expect(
      nombreVisibleEmpresa({
        razon_social: 'Empresa Andina S.A.C.',
        nombre_portal: 'Andina Segura',
      }),
    ).toBe('Andina Segura');
  });

  it.each([null, undefined, '', '   '])(
    'RN-ORG-07: si nombre_portal es %j, muestra la razón social',
    (nombrePortal) => {
      expect(
        nombreVisibleEmpresa({
          razon_social: 'Empresa Andina S.A.C.',
          nombre_portal: nombrePortal,
        }),
      ).toBe('Empresa Andina S.A.C.');
    },
  );
});

describe('T-100 (#489) · Iniciales de la empresa en la ficha del menú', () => {
  it.each([
    ['Empresa Andina S.A.C.', 'EA'],
    ['Empresa Andina', 'EA'],
    ['Transportes del Sur S.A.', 'TS'],
    ['Inversiones La Unión E.I.R.L.', 'IU'],
    ['Constructora Pérez S. A. C.', 'CP'],
    ['Minera Ñaupa SRL', 'MÑ'],
    ['  servicios   generales  sac ', 'SG'],
    ['Andina Segura', 'AS'],
    ['FeSeguros', 'F'],
    ['NOVIT Learning', 'NL'],
    ['Agrícola San José de los Andes S.A.A.', 'AS'],
    ['Grupo Andino, S.A.C.', 'GA'],
  ])('T-100: «%s» da «%s»', (nombre, iniciales) => {
    expect(inicialesEmpresa(nombre)).toBe(iniciales);
  });

  it('T-100: las medidas de color de la ficha y de los grupos son las de la muestra aprobada', () => {
    expect(marca.colores.menuGrupo).toBe('#7FA3B8');
    expect(marca.colores.menuApoyo).toBe('#8FB3C7');
  });
});

import { describe, expect, it } from 'vitest';
import { INSIGNIAS, NIVELES } from '../logros/logros.js';
import {
  MARCAS,
  claveDeEmpresa,
  conArticulo,
  conVocabulario,
  contar,
  enlaceConMarca,
  esClaveMarca,
  marcaPorClave,
  textoDeMarca,
  type PaletaMarca,
  vocabularioDe,
} from './index.js';

function luminancia(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const canal = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255);
}
const contraste = (x: string, y: string): number => {
  const [a, b] = [luminancia(x), luminancia(y)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

type Par = readonly [keyof PaletaMarca, keyof PaletaMarca];
const TEXTO: readonly Par[] = [
  ['texto', 'superficie'],
  ['texto', 'velo'],
  ['texto', 'fondo'],
  ['textoSecundario', 'superficie'],
  ['textoSecundario', 'velo'],
  ['textoSecundario', 'fondo'],
  ['superficie', 'noche'],
  ['superficie', 'profundo'],
  ['superficie', 'primario'],
  ['superficie', 'primarioOscuro'],
  ['superficie', 'menuFicha'],
  ['superficie', 'errorTexto'],
  ['claro', 'noche'],
  ['claro', 'profundo'],
  ['menuTexto', 'noche'],
  ['menuGrupo', 'noche'],
  ['menuApoyo', 'menuFicha'],
  ['primarioOscuro', 'superficie'],
  ['primarioOscuro', 'velo'],
  ['primarioOscuro', 'fondo'],
  ['exitoTexto', 'exitoFondo'],
  ['advertenciaTexto', 'advertenciaFondo'],
  ['errorTexto', 'errorFondo'],
];
const NO_TEXTO: readonly Par[] = [
  ['bordeControl', 'superficie'],
  ['bordeControl', 'fondo'],
  ['bordeControl', 'velo'],
  ['foco', 'superficie'],
  ['foco', 'fondo'],
  ['primario', 'superficie'],
  ['primario', 'velo'],
  ['exito', 'superficie'],
];

describe('T-172 (#625) registro de marcas', () => {
  it.each(Object.values(MARCAS))('$clave cumple el contraste AA de WCAG 2.1', (m) => {
    for (const [a, b] of TEXTO) {
      expect(contraste(m.colores[a], m.colores[b]), `${a}/${b}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const [a, b] of NO_TEXTO) {
      expect(contraste(m.colores[a], m.colores[b]), `${a}/${b}`).toBeGreaterThanOrEqual(3);
    }
    expect(contraste(m.correo.apoyoOscuro, m.colores.primarioOscuro)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(m.correo.pie, m.colores.noche)).toBeGreaterThanOrEqual(4.5);
  });

  it('SANNA usa el verde liso que fijó NOVIT en botones, menú, cabeceras y franjas', () => {
    const { primario, noche, profundo } = marcaPorClave('sanna').colores;
    expect([primario, noche, profundo]).toEqual(['#2A7B40', '#2A7B40', '#2A7B40']);
    expect(marcaPorClave('feseguros').colores.primario).toBe('#287DA1');
  });

  it('la clave del registro es la de la marca y tiene el formato de la base', () => {
    for (const [clave, m] of Object.entries(MARCAS)) {
      expect(m.clave).toBe(clave);
      expect(esClaveMarca(clave)).toBe(true);
    }
    expect(esClaveMarca('../x')).toBe(false);
    expect(esClaveMarca('FeSeguros')).toBe(false);
  });

  it('sin clave, con una desconocida o con una propiedad heredada usa la predeterminada', () => {
    for (const clave of [undefined, null, 'otra', 'constructor', 'toString']) {
      expect(marcaPorClave(clave).clave).toBe('feseguros');
    }
  });
});

describe('T-172 (#625) enlaces de los correos con su marca', () => {
  const web = 'https://portal.test';
  const con = (enlace: string, clave: string) => enlaceConMarca(enlace, web, marcaPorClave(clave));

  it('agrega la marca antes del ancla y una sola vez; los de FeSeguros y los ajenos no cambian', () => {
    expect(con(`${web}/mis-cursos`, 'sanna')).toBe(`${web}/mis-cursos?marca=sanna`);
    expect(con(`${web}/rutas#ruta-1`, 'sanna')).toBe(`${web}/rutas?marca=sanna#ruta-1`);
    const recuperar = `${web}/restablecer?token=x&marca=sanna`;
    expect(con(recuperar, 'sanna')).toBe(recuperar);
    expect(con(`${web}/admin/activacion?pestana=charla`, 'sanna')).toMatch(/charla&marca=sanna$/);
    expect(con(`${web}/mis-cursos`, 'feseguros')).toBe(`${web}/mis-cursos`);
    expect(con('https://otro.test/x', 'sanna')).toBe('https://otro.test/x');
  });
});

describe('T-172 (#625) vocabulario por tipo', () => {
  it('sede y cargo: el encabezado cambia y un nombre propio no', () => {
    expect(conVocabulario('Cargo', 'iafas')).toBe('Perfil');
    expect(conVocabulario('Sede', 'iafas')).toBe('Grupo');
    expect(conVocabulario('Ranking de sedes', 'iafas')).toBe('Ranking de grupos');
    expect(conVocabulario('ver por sede, curso o estado', 'iafas')).toBe(
      'ver por grupo, curso o estado',
    );
    expect(conVocabulario('Sede Norte', 'iafas')).toBe('Sede Norte');
    expect(conVocabulario('Cargo', 'seguros')).toBe('Cargo');
  });

  it('nombra a cada quien según el tipo, con artículo y número', () => {
    expect(conArticulo(vocabularioDe('seguros').empresa)).toBe('la empresa');
    expect(conArticulo(vocabularioDe('iafas').empresa)).toBe('el plan');
    expect(conArticulo(vocabularioDe('iafas').trabajador, true)).toBe('los afiliados');
    expect(contar(1, vocabularioDe('iafas').trabajador)).toBe('1 afiliado');
    expect(vocabularioDe(null)).toBe(vocabularioDe('seguros'));
  });

  it('en seguros el texto no cambia; en IAFAS cambian las palabras y no las variables', () => {
    const texto = 'Tu empresa te inscribió. {{empresa}} avisa a la empresa y a los trabajadores.';
    expect(conVocabulario(texto, 'seguros')).toBe(texto);
    expect(conVocabulario(texto, 'iafas')).toBe(
      'Tu plan te inscribió. {{empresa}} avisa al plan y a los afiliados.',
    );
    expect(conVocabulario('Nivel 6 · Referente SST', 'iafas')).toBe('Nivel 6 · Referente de salud');
  });

  it('RN-LOG-05 y RN-LOG-06: niveles e insignias con palabras de salud; en seguros no cambian', () => {
    const nombres = NIVELES.map((n) => n.nombre);
    expect(nombres.map((n) => conVocabulario(n, 'seguros'))).toEqual(nombres);
    expect(nombres.map((n) => conVocabulario(n, 'iafas'))).toEqual([
      'Aprendiz',
      'Explorador',
      'Constante',
      'Promotor de bienestar',
      'Líder en bienestar',
      'Referente de salud',
    ]);
    const textos = INSIGNIAS.flatMap((i) => [i.nombre, i.descripcion]);
    expect(textos.map((x) => conVocabulario(x, 'seguros'))).toEqual(textos);
    for (const x of textos) {
      expect(conVocabulario(x, 'iafas')).not.toMatch(/colaborador|empresa|trabaj|prevenci|SST/i);
    }
  });
});

describe('T-178 (#634) Grandia, una EPS con los cursos de FeSeguros', () => {
  const grandia = marcaPorClave('grandia');

  it('mismo tipo y mismas palabras que FeSeguros, con su nombre, su prefijo y «EPS»', () => {
    expect(grandia).toMatchObject({ tipo: 'seguros', entidad: 'EPS', prefijoCertificado: 'GR' });
    expect(textoDeMarca('Los trabajadores de FeSeguros, tu aseguradora', grandia)).toBe(
      'Los trabajadores de Grandia EPS, tu EPS',
    );
    const texto = 'Los trabajadores de FeSeguros, tu aseguradora';
    expect(textoDeMarca(texto, marcaPorClave('feseguros'))).toBe(texto);
  });

  it('cada marca tiene su prefijo de certificado, su logo y su color', () => {
    const todas = Object.values(MARCAS);
    for (const dato of [
      todas.map((m) => m.prefijoCertificado),
      todas.map((m) => m.logo?.color),
      todas.map((m) => m.colores.primario),
    ]) {
      expect(new Set(dato).size).toBe(todas.length);
    }
  });
});

describe('RN-ORG-10 (T-172 #625): empresa cliente de una IAFAS', () => {
  const empresa = (tipo: 'cliente' | 'plan_salud', clave: string, deSalud: boolean) =>
    marcaPorClave(
      claveDeEmpresa({ tipo, aseguradora: { clave, tipo: deSalud ? 'iafas' : 'seguros' } }),
    );

  it('misma marca y otras palabras: sigue siendo una empresa, con afiliados', () => {
    const m = empresa('cliente', 'sanna', true);
    expect(m).toMatchObject({ clave: 'sanna', empresaCliente: true, prefijoCertificado: 'SN' });
    expect(textoDeMarca('Los trabajadores de la empresa, por sede', m)).toBe(
      'Los afiliados de la empresa, por sede',
    );
    expect(vocabularioDe(m.tipo, m.empresaCliente).roles.admin_empresa).toBe(
      'Administrador de la empresa cliente',
    );
  });

  it('un plan y las empresas de la primera marca no cambian', () => {
    expect(empresa('plan_salud', 'sanna', true)).toBe(marcaPorClave('sanna'));
    expect(empresa('cliente', 'feseguros', false)).toBe(marcaPorClave('feseguros'));
    expect(vocabularioDe('iafas').roles.admin_empresa).toBe('Gestor del plan');
  });
});

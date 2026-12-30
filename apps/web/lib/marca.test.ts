import { MARCAS, marcaPorClave } from '@novit/reglas';
import { afterEach, describe, expect, it } from 'vitest';
import {
  aseguradoraDe,
  CLAVE_MARCA_GUARDADA,
  conMarca,
  CSS_MARCAS,
  GUION_MARCA,
  marcaDelPerfil,
  marcaGuardada,
  marcaPuesta,
  ponerMarca,
  resolverMarca,
  rutaIngresar,
  textoEnPantalla,
} from './marca';

const sanna = marcaPorClave('sanna');
const feseguros = marcaPorClave('feseguros');

afterEach(() => {
  ponerMarca(null, true);
  window.history.replaceState(null, '', '/');
});

/** Ejecuta el guion del <head> en una dirección, con una marca guardada o sin ella. */
function guion(direccion: string, guardada: string | null) {
  ponerMarca(null, true);
  if (guardada !== null) localStorage.setItem(CLAVE_MARCA_GUARDADA, guardada);
  window.history.replaceState(null, '', direccion);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- es el guion en línea del <head>.
  new Function(GUION_MARCA)();
  return { clave: marcaPuesta(), guardada: marcaGuardada() };
}

describe('RN-ORG-07 · T-173: marca que muestra la web', () => {
  it.each([
    ['/sanna/ingresar', null, 'sanna', 'sanna'],
    ['/feseguros/ingresar', 'sanna', 'feseguros', 'feseguros'],
    ['/grandia/ingresar', 'feseguros', 'grandia', 'grandia'],
    ['/grandia', 'sanna', 'grandia', 'sanna'],
    ['/catalogo?marca=grandia', null, 'grandia', 'grandia'],
    ['/sanna', null, 'sanna', null],
    ['/recuperar?marca=sanna', null, 'sanna', 'sanna'],
    ['/recuperar?marca=otra', 'sanna', 'sanna', 'sanna'],
    ['/ingresar', 'sanna', null, null],
    ['/inicio', 'sanna', 'sanna', 'sanna'],
    ['/inicio', 'desconocida', null, null],
    ['/inicio', null, null, null],
  ])('T-173: %s con «%s» guardada muestra %s y deja %s', (direccion, antes, clave, despues) => {
    expect(guion(direccion, antes)).toEqual({ clave, guardada: despues });
    // La navegación sin recarga decide lo mismo que el guion.
    const url = new URL(direccion, 'https://ejemplo.pe');
    expect(resolverMarca(url.pathname, url.search, antes).clave).toBe(clave);
  });

  it('T-173: el login y los enlaces de acceso conservan la marca; sin elegir, siguen los de siempre', () => {
    expect([rutaIngresar(null), conMarca('/recuperar', null)]).toEqual(['/ingresar', '/recuperar']);
    ponerMarca('sanna');
    expect(rutaIngresar()).toBe('/sanna/ingresar');
    expect(conMarca('/recuperar')).toBe('/recuperar?marca=sanna');
  });

  it('T-173: GET /me manda; quien es de FeSeguros y entró por /ingresar vuelve a /ingresar', () => {
    marcaDelPerfil({ clave: 'feseguros' });
    expect([marcaPuesta(), rutaIngresar()]).toEqual([null, '/ingresar']);
    marcaDelPerfil({ clave: 'sanna' });
    expect([marcaPuesta(), marcaGuardada()]).toEqual(['sanna', 'sanna']);
    // El superadmin no tiene aseguradora: conserva la que eligió.
    marcaDelPerfil(null);
    expect(marcaPuesta()).toBe('sanna');
    marcaDelPerfil({ clave: 'feseguros' });
    expect(marcaPuesta()).toBe('feseguros');
  });

  it('T-173: el CSS solo cambia los colores de las marcas que no son la predeterminada', () => {
    expect(CSS_MARCAS).toContain("html[data-marca='sanna']");
    expect(CSS_MARCAS).toContain(sanna.colores.primario);
    expect(CSS_MARCAS).not.toContain("html[data-marca='feseguros']");
  });

  it('T-173: cada marca tiene su logo con su proporción', () => {
    for (const m of Object.values(MARCAS)) expect(aseguradoraDe(m).logo_url).toContain(m.clave);
    expect(aseguradoraDe(sanna)).toMatchObject({ logo_ancho: 1174, logo_alto: 382 });
  });
});

describe('T-173: palabras de una IAFAS', () => {
  it.each([
    ['Trabajadores al día', 'Afiliados al día'],
    ['Cumplimiento por empresa', 'Cumplimiento por plan'],
    ['todas las empresas', 'todos los planes'],
    ['Avance por sede', 'Avance por grupo'],
    ['Todas las sedes', 'Todos los grupos'],
    ['Sedes, áreas y puestos', 'Grupos, áreas y perfiles'],
    ['← Volver al cliente', '← Volver al plan'],
    ['Haz clic en una sede para filtrar', 'Haz clic en un grupo para filtrar'],
    ['Admin empresa', 'Gestor del plan'],
    ['Supervisor', 'Asesor de salud'],
    ['Este curso lo asigna tu empresa.', 'Este curso lo asigna tu plan.'],
  ])('«%s» se lee «%s» y en FeSeguros no cambia', (antes, despues) => {
    expect(textoEnPantalla(antes, sanna)).toBe(despues);
    expect(textoEnPantalla(antes, feseguros)).toBe(antes);
  });
});

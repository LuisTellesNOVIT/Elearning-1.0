import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CodigoEstadoVisible, MiMatricula } from '../../../lib/cursos';
import { apiConError } from '../../../pruebas/api-falsa';
import vivas from '../../../components/tarjeta-curso.module.css';
import { PantallaMisCursos } from './pantalla-mis-cursos';
import { datoDe } from './tarjeta-mi-curso';

// T-90 (#466): en Mis cursos cada tarjeta lleva el efecto al pasar el mouse con el color de su
// estado, y «⬇ Descargar para ver offline» ya no está en las tarjetas (pasó al detalle del curso,
// RN-PRO-07, P-118 #217). «⬇ Descargar obligatorios» sigue aquí (T-85 #440).

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));
vi.mock('../../../lib/sesion', async (original) => ({
  ...(await original<object>()),
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

const matricula = (
  n: number,
  titulo: string,
  codigo: CodigoEstadoVisible,
  obligatorio = true,
): MiMatricula => ({
  id: `m${n}`,
  origen: 'empresa',
  estado: codigo === 'vencido' ? 'vencido' : 'en_curso',
  estado_visible: { codigo, etiqueta: codigo },
  avance_pct: 40,
  nota_final: null,
  nota_minima: 14,
  obligatorio,
  fecha_limite: null,
  puede_rendir_desde: null,
  certificado: null,
  bloqueo: { bloqueado: false, mensaje: null },
  curso: {
    id: `c${n}`,
    codigo: `C-${n}`,
    titulo,
    portada_url: '/portada.png',
    duracion_min: 60,
    estado: 'publicado',
    categoria: { id: 'cat', nombre: 'Seguridad' },
    lecciones_total: 5,
    lecciones_descargables: 3,
  },
});

const MATRICULAS = [
  matricula(1, 'Trabajos en altura', 'en_curso'),
  matricula(2, 'Uso correcto de EPP', 'aprobado'),
  matricula(3, 'Espacios confinados', 'vencido'),
  matricula(4, 'Primeros auxilios', 'por_vencer'),
  matricula(5, 'Orden y limpieza', 'no_iniciado', false),
];

beforeEach(() => {
  localStorage.clear();
  apiConError(403, { '/me/matriculas': { datos: MATRICULAS, total: MATRICULAS.length } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const tarjeta = async (titulo: string) => {
  const enlace = await screen.findByRole('link', { name: titulo });
  const articulo = enlace.closest('article');
  if (!articulo) throw new Error(`Falta la tarjeta de ${titulo}.`);
  return articulo;
};

describe('Mis cursos · tarjetas (T-90 #466)', () => {
  it('T-90: cada tarjeta lleva el efecto al pasar el mouse con el estado de su curso', async () => {
    render(<PantallaMisCursos />);
    const casos: [string, CodigoEstadoVisible][] = [
      ['Trabajos en altura', 'en_curso'],
      ['Uso correcto de EPP', 'aprobado'],
      ['Espacios confinados', 'vencido'],
      ['Primeros auxilios', 'por_vencer'],
      ['Orden y limpieza', 'no_iniciado'],
    ];
    for (const [titulo, estado] of casos) {
      const t = await tarjeta(titulo);
      expect(t.className).toContain(vivas.tarjeta);
      expect(t.getAttribute('data-estado')).toBe(estado);
    }
  });

  it('T-90, RN-PRO-07: «⬇ Descargar para ver offline» no está en las tarjetas; «Descargar obligatorios» sí', async () => {
    render(<PantallaMisCursos />);
    await tarjeta('Trabajos en altura');
    expect(screen.queryByRole('button', { name: /para ver offline/ })).toBeNull();
    expect(screen.queryByText('⬇ Descargar para ver offline')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sin señal' }));
    expect(screen.getByRole('button', { name: '⬇ Descargar obligatorios' })).toBeTruthy();
  });

  it('T-90: la acción de cada tarjeta lleva al detalle del curso, donde está la descarga', async () => {
    render(<PantallaMisCursos />);
    const t = await tarjeta('Trabajos en altura');
    const accion = t.querySelector(
      'a[aria-label^="Continuar"], a[aria-label*="Trabajos en altura"]',
    );
    expect(accion?.getAttribute('href')).toBe('/cursos/c1');
  });
});

describe('Mis cursos · filtros en una línea y tarjetas compactas (T-109 #515)', () => {
  it('T-109: los estados llevan su cantidad y no aparecen los que no tienen cursos', async () => {
    render(<PantallaMisCursos />);
    await tarjeta('Trabajos en altura');
    const estados = within(screen.getByRole('list', { name: 'Estado de los cursos' }));
    expect(estados.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Todos · 5',
      'En curso · 1',
      'No iniciado · 1',
      'Aprobado · 1',
      'Por vencer · 1',
      'Vencido · 1',
    ]);
    fireEvent.change(screen.getByLabelText('Buscar en mis cursos'), {
      target: { value: 'altura' },
    });
    // Con una búsqueda los estados no cambian de lugar; solo su cantidad.
    expect(estados.getAllByRole('button')).toHaveLength(6);
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('T-109: «Solo obligatorios» se activa y se quita con el mismo botón', async () => {
    render(<PantallaMisCursos />);
    await tarjeta('Trabajos en altura');
    const solo = screen.getByRole('button', { name: 'Solo obligatorios' });
    fireEvent.click(solo);
    expect(solo.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByRole('article')).toHaveLength(4);
    fireEvent.click(solo);
    expect(screen.getAllByRole('article')).toHaveLength(5);
  });

  it('T-109: la tarjeta dice las lecciones y la vigencia, la fecha límite o la nota mínima', async () => {
    const base = matricula(1, 'Trabajos en altura', 'en_curso');
    const certificado = (estado: string) => ({ id: 'x', estado, vence_en: '2027-11-10' });
    expect(datoDe(base)).toBe('Nota mínima para aprobar: 14');
    expect(datoDe({ ...base, fecha_limite: '2027-01-15' })).toBe(
      'Fecha límite: 15/01/2027 · Nota mínima: 14',
    );
    expect(datoDe({ ...base, certificado: certificado('vigente') })).toBe(
      'Certificado vigente hasta 10/11/2027',
    );
    expect(datoDe({ ...base, certificado: certificado('vencido') })).toBe(
      'Tu certificado venció el 10/11/2027',
    );
    render(<PantallaMisCursos />);
    expect((await tarjeta('Trabajos en altura')).textContent).toContain('1 h · 5 lecciones');
  });
});

describe('Mis cursos · agrupados por ruta (T-133)', () => {
  const enRuta = (n: number, orden: number) => ({
    id: `c${n}`,
    codigo: `C-${n}`,
    titulo: `Curso ${n}`,
    duracion_min: 60,
    orden,
    prerrequisito_curso_id: null,
    matricula_id: `m${n}`,
    estado_visible: { codigo: 'en_curso', etiqueta: 'En curso' },
    avance_pct: 40,
    fecha_limite: null,
    certificado: null,
    bloqueo: { bloqueado: false, mensaje: null },
  });
  const ruta = (id: string, nombre: string, cursos: number[]) => ({
    id,
    nombre,
    descripcion: null,
    duracion_min: 60 * cursos.length,
    cursos_aprobados: 1,
    cursos_total: cursos.length,
    avance_pct: 50,
    cursos: cursos.map((n, i) => enRuta(n, i + 1)),
  });
  const estado = (texto: string) => {
    const lista = within(screen.getByRole('list', { name: 'Estado de los cursos' }));
    const boton = lista.getAllByRole('button').find((b) => b.textContent === texto);
    if (!boton) throw new Error(`Falta el estado «${texto}».`);
    return boton;
  };
  const titulosDe = (nombre: string) =>
    within(screen.getByRole('list', { name: `Cursos de ${nombre}` }))
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);

  beforeEach(() => {
    const datos = [ruta('r1', 'Inducción', [2, 1]), ruta('r2', 'Emergencias', [4, 1])];
    apiConError(403, {
      '/me/matriculas': { datos: MATRICULAS, total: MATRICULAS.length },
      '/me/rutas': { datos, total: datos.length },
    });
  });

  it('T-133: un bloque por ruta, con sus cursos en el orden de la ruta, y «Otros cursos» al final', async () => {
    render(<PantallaMisCursos />);
    await screen.findByRole('heading', { level: 2, name: 'Inducción' });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Inducción',
      'Emergencias',
      'Otros cursos',
    ]);
    expect(titulosDe('Inducción')).toEqual(['Uso correcto de EPP', 'Trabajos en altura']);
    // «Trabajos en altura» está en las dos rutas y se ve en las dos.
    expect(titulosDe('Emergencias')).toEqual(['Primeros auxilios', 'Trabajos en altura']);
    expect(titulosDe('Otros cursos')).toEqual(['Espacios confinados', 'Orden y limpieza']);
    // El contador y el aviso cuentan cada curso una sola vez.
    expect(estado('Todos · 5')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('5 cursos');
  });

  it('T-133: los filtros se aplican dentro de cada ruta y ocultan las que quedan sin cursos', async () => {
    render(<PantallaMisCursos />);
    await screen.findByRole('heading', { level: 2, name: 'Inducción' });
    fireEvent.click(estado('Aprobado · 1'));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Inducción',
    ]);
    fireEvent.click(estado('En curso · 1'));
    // Conserva su lugar en la ruta aunque el curso anterior no se vea.
    const altura = within(screen.getByRole('list', { name: 'Cursos de Inducción' }));
    expect(altura.getByRole('listitem').getAttribute('value')).toBe('2');
  });

  it('T-133: si las rutas no cargan o no tiene ninguna, la lista va sin agrupar', async () => {
    apiConError(403, { '/me/matriculas': { datos: MATRICULAS, total: MATRICULAS.length } });
    render(<PantallaMisCursos />);
    await tarjeta('Trabajos en altura');
    expect(screen.queryByText('Otros cursos')).toBeNull();
    expect(screen.getAllByRole('article')).toHaveLength(5);
  });
});

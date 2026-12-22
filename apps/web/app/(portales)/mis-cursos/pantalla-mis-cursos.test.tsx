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

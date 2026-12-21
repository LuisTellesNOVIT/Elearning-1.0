import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CodigoEstadoVisible, MiMatricula } from '../../../lib/cursos';
import { apiConError } from '../../../pruebas/api-falsa';
import vivas from './mis-cursos.module.css';
import { PantallaMisCursos } from './pantalla-mis-cursos';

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
): MiMatricula =>
  ({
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
      expect(t.className).toContain(vivas.viva);
      expect(t.getAttribute('data-estado')).toBe(estado);
    }
  });

  it('T-90, RN-PRO-07: «⬇ Descargar para ver offline» no está en las tarjetas; «Descargar obligatorios» sí', async () => {
    render(<PantallaMisCursos />);
    await tarjeta('Trabajos en altura');
    expect(screen.queryByRole('button', { name: /para ver offline/ })).toBeNull();
    expect(screen.queryByText('⬇ Descargar para ver offline')).toBeNull();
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

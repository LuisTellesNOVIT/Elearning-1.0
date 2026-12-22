// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EvaluacionDeMatricula } from '../../../../../lib/evaluacion';
import { type CursoDeEvaluacion, Introduccion } from './introduccion';

vi.mock('../../../../../components/encuestas-pendientes', () => ({
  BotonEncuestaDelCurso: () => null,
}));

const leccion = (n: number, mi_progreso: 'pendiente' | 'en_curso' | 'completada') => ({
  id: `l${n}`,
  titulo: `Lección ${n}`,
  tipo: 'video',
  orden: n,
  duracion_min: 5,
  permite_offline: true,
  mi_progreso,
});
const curso: CursoDeEvaluacion = {
  portada_url: '/muestra/cursos/rcp.jpg',
  bloqueo: { bloqueado: false, mensaje: null },
  modulos: [
    { id: 'm1', titulo: 'Módulo 1', orden: 1, lecciones: [leccion(1, 'completada')] },
    {
      id: 'm2',
      titulo: 'Módulo 2',
      orden: 2,
      lecciones: [2, 3, 4, 5].map((n) => leccion(n, n === 2 ? 'en_curso' : 'pendiente')),
    },
  ],
};
const FALTA = 'Completa todas las lecciones para rendir la evaluación.';
const estado = (cambios: Partial<EvaluacionDeMatricula> = {}): EvaluacionDeMatricula => ({
  matricula: {
    id: 'mat',
    estado: 'en_curso',
    avance_pct: 85,
    nota_minima: 14,
    nota_final: null,
    intentos_usados: 0,
    intentos_restantes: 3,
    puede_rendir_desde: null,
  },
  curso: { id: 'c1', titulo: 'RCP' },
  evaluacion: {
    cantidad_sorteo: 20,
    tiempo_limite_min: 30,
    intentos_max: 3,
    espera_horas: 24,
    mostrar_respuestas: false,
  },
  habilitada: false,
  motivo: { regla: 'RN-PRO-05', mensaje: FALTA },
  intento_en_curso: null,
  mejor_nota: null,
  aprobado: false,
  ...cambios,
});
const pintar = (e: EvaluacionDeMatricula, c = curso) =>
  render(
    <Introduccion estado={e} curso={c} abriendo={false} aviso={null} onAbrir={() => undefined} />,
  );

describe('Entrada a la evaluación final (T-120)', () => {
  it('RN-PRO-05: dice cuántas lecciones faltan y lleva a cada una', () => {
    pintar(estado());
    expect(screen.getByText('Te faltan 4 lecciones')).toBeTruthy();
    expect(screen.getByText(FALTA)).toBeTruthy();
    const lista = screen.getByRole('list', { name: 'Lecciones pendientes' });
    const enlaces = within(lista).getAllByRole('link');
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(
      ['l2', 'l3', 'l4'].map((l) => `/cursos/c1/lecciones/${l}`),
    );
    expect(screen.getByRole('link', { name: 'Ver 1 lección más' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continuar la lección' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Comenzar evaluación' })).toBeNull();
  });

  it('RN-RUT-04: con el curso bloqueado no ofrece lecciones', () => {
    pintar(estado(), { ...curso, bloqueo: { bloqueado: true, mensaje: 'Bloqueado' } });
    expect(screen.queryByRole('list', { name: 'Lecciones pendientes' })).toBeNull();
  });

  it('RN-EVA-05: en la espera muestra el motivo de la API, no las lecciones', () => {
    pintar(estado({ motivo: { regla: 'RN-EVA-05', mensaje: 'Podrás volver a intentarlo el…' } }));
    expect(screen.getByText('Aún no disponible')).toBeTruthy();
    expect(screen.getByText('Podrás volver a intentarlo el…')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Lecciones pendientes' })).toBeNull();
  });

  it('habilitada ofrece comenzar; con un intento abierto, continuar (RN-EVA-07)', () => {
    const { unmount } = pintar(estado({ habilitada: true, motivo: null }));
    expect(screen.getByText('Lista para rendir')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Comenzar evaluación' })).toBeTruthy();
    unmount();
    const abierto = { id: 'i', nro: 1, iniciado_en: '', vence_en: '' };
    pintar(estado({ intento_en_curso: abierto }));
    expect(screen.getByRole('button', { name: 'Continuar evaluación' })).toBeTruthy();
  });
});

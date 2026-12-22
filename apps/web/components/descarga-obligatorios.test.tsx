import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MiMatricula } from '../lib/cursos';
import type * as ModuloDescargas from '../lib/descargas';
import { type CursoDescargado, descargarCursos, prepararCursos } from '../lib/descargas';
import { DescargaObligatorios } from './descarga-obligatorios';

// T-85 (#440; P-178 #433, punto 10; RN-PRO-07): «⬇ Descargar obligatorios» muestra antes el tamaño
// total y baja los cursos en secuencia.

vi.mock('../lib/descargas', async (original) => ({
  ...(await original<typeof ModuloDescargas>()),
  prepararCursos: vi.fn(),
  descargarCursos: vi.fn(),
}));

const MB = 1024 * 1024;
const matricula = (id: string, cambios: Partial<MiMatricula> = {}) =>
  ({
    id: `m-${id}`,
    obligatorio: true,
    estado: 'en_curso',
    bloqueo: { bloqueado: false, mensaje: null },
    curso: { id, titulo: `Curso ${id}`, lecciones_descargables: 2 },
    ...cambios,
  }) as unknown as MiMatricula;
const preparada = (id: string, bytes: number) =>
  ({
    detalle: { id, titulo: `Curso ${id}` },
    bytes,
  }) as unknown as ModuloDescargas.DescargaPreparada;
const descargado = (id: string, bytes: number) =>
  ({ curso_id: id, bytes }) as unknown as CursoDescargado;

const nada = () => undefined;
const pintar = (matriculas: MiMatricula[], descargados: CursoDescargado[] = []) => {
  const onCambio = vi.fn();
  const onEnMarcha = vi.fn();
  render(
    <DescargaObligatorios
      usuarioId="u"
      matriculas={matriculas}
      descargados={descargados}
      onEnMarcha={onEnMarcha}
      onCambio={onCambio}
    />,
  );
  // T-109 (#515): el panel se abre con «Sin señal», en los filtros.
  const abrir = screen.queryByRole('button', { name: /^Sin señal/ });
  if (abrir) fireEvent.click(abrir);
  return { onCambio, onEnMarcha };
};
const boton = () => screen.queryByRole('button', { name: '⬇ Descargar obligatorios' });

describe('«Descargar obligatorios» (T-85 #440, RN-PRO-07, CP-PRO-25)', () => {
  beforeEach(() => {
    vi.mocked(prepararCursos).mockReset();
    vi.mocked(descargarCursos).mockReset();
  });

  it('CP-PRO-25: muestra el tamaño total y el de cada curso, y descarga solo al confirmar', async () => {
    const lista = [preparada('sst', 10 * MB), preparada('epp', 5 * MB)];
    vi.mocked(prepararCursos).mockResolvedValue(lista);
    vi.mocked(descargarCursos).mockImplementation((_u, _p, alEmpezar, alTerminar) => {
      alEmpezar(1, 'Curso sst');
      alTerminar();
      return new Promise(nada);
    });
    const { onCambio, onEnMarcha } = pintar([
      matricula('sst'),
      matricula('epp'),
      matricula('alt', { obligatorio: false }),
      matricula('loto', { bloqueo: { bloqueado: true, mensaje: 'Primero aprueba SST.' } }),
    ]);
    fireEvent.click(boton() as HTMLElement);
    const confirmar = await screen.findByRole('button', { name: 'Descargar 15.0 MB' });
    expect(vi.mocked(prepararCursos).mock.calls[0]?.[0].map((c) => c.id)).toEqual(['sst', 'epp']);
    expect(
      screen.getByText(/2 cursos obligatorios, uno por uno \(15\.0 MB en total\)/),
    ).toBeTruthy();
    expect(screen.getByText('Curso sst · 10.0 MB')).toBeTruthy();
    expect(screen.getByText('No se incluye Curso loto: Primero aprueba SST.')).toBeTruthy();
    expect(descargarCursos).not.toHaveBeenCalled();

    fireEvent.click(confirmar);
    await waitFor(() => {
      expect(screen.getByText('Descargando curso 1 de 2: Curso sst…')).toBeTruthy();
    });
    expect(onCambio).toHaveBeenCalledTimes(1);
    expect(onEnMarcha).toHaveBeenLastCalledWith(true);
  });

  it('CP-PRO-25: «Cancelar» no descarga nada', async () => {
    vi.mocked(prepararCursos).mockResolvedValue([preparada('sst', MB)]);
    const { onEnMarcha } = pintar([matricula('sst')]);
    fireEvent.click(boton() as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(boton()).not.toBeNull();
    expect(descargarCursos).not.toHaveBeenCalled();
    expect(onEnMarcha).toHaveBeenLastCalledWith(false);
  });

  it('CP-PRO-25: si un curso falla, dice cuál y permite reintentar', async () => {
    const { ErrorSecuencia } = await import('../lib/descargas');
    vi.mocked(prepararCursos).mockResolvedValue([preparada('sst', MB)]);
    vi.mocked(descargarCursos).mockRejectedValue(
      new ErrorSecuencia('Curso sst', 'No hay espacio suficiente en tu celular para este curso.'),
    );
    pintar([matricula('sst')]);
    fireEvent.click(boton() as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Descargar 1.0 MB' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Curso sst: No hay espacio suficiente en tu celular para este curso.',
    );
    expect(boton()).not.toBeNull();
  });

  it('CP-PRO-25: con todos descargados lo dice y no ofrece el botón', () => {
    pintar([matricula('sst')], [descargado('sst', 3 * MB)]);
    expect(boton()).toBeNull();
    expect(screen.getByText(/1 descargado · 3\.0 MB/)).toBeTruthy();
    expect(
      screen.getByText('✓ Tus cursos obligatorios están disponibles sin conexión.'),
    ).toBeTruthy();
  });

  it('CP-PRO-25: sin obligatorios descargables no aparece', () => {
    pintar([matricula('alt', { obligatorio: false })]);
    expect(screen.queryByText('Modo offline para obra y mina')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sin señal/ })).toBeNull();
  });

  it('T-109: «Sin señal» dice cuántos hay descargados y se cierra con Escape o al pulsar fuera', () => {
    pintar([matricula('sst'), matricula('epp')], [descargado('sst', 3 * MB)]);
    const abrir = screen.getByRole('button', { name: 'Sin señal · 1' });
    expect(abrir.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(abrir.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(abrir);
    expect(boton()).toBeNull();
    fireEvent.click(abrir);
    expect(boton()).not.toBeNull();
    fireEvent(document.body, new Event('pointerdown', { bubbles: true }));
    expect(abrir.getAttribute('aria-expanded')).toBe('false');
  });
});

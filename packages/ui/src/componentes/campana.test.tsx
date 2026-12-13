import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { violacionesAccesibilidad } from '../pruebas/axe.js';
import {
  CampanaNotificaciones,
  etiquetaDeTipo,
  haceCuanto,
  type NotificacionCampana,
} from './campana.js';

const ahora = new Date('2026-12-14T15:00:00Z');
const hace = (minutos: number) => new Date(ahora.getTime() - minutos * 60_000).toISOString();

const notificaciones: NotificacionCampana[] = [
  {
    id: 'n1',
    tipo: 'vencimiento',
    titulo: 'Tu certificado de Uso correcto de EPP vence en 12 días.',
    enlace: '/mis-cursos',
    creado_en: hace(60),
    leida_en: null,
  },
  {
    id: 'n2',
    tipo: 'certificado',
    titulo: 'Te reenviamos tu certificado de Trabajo en altura.',
    enlace: null,
    creado_en: hace(10),
    leida_en: hace(5),
  },
];

function montar(extra: Partial<Parameters<typeof CampanaNotificaciones>[0]> = {}) {
  const alMarcarLeida = vi.fn();
  const alMarcarTodas = vi.fn();
  const alAbrir = vi.fn();
  const vista = render(
    <CampanaNotificaciones
      notificaciones={notificaciones}
      noLeidas={1}
      alMarcarLeida={alMarcarLeida}
      alMarcarTodas={alMarcarTodas}
      alAbrir={alAbrir}
      ahora={ahora}
      {...extra}
    />,
  );
  return { ...vista, alMarcarLeida, alMarcarTodas, alAbrir };
}

describe('Campana de notificaciones (07 §12, T-24 #193)', () => {
  it('el botón dice cuántas hay sin leer y abre el panel «Notificaciones»', async () => {
    const { alAbrir } = montar();
    const boton = screen.getByRole('button', { name: 'Notificaciones, 1 sin leer' });
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).toBeNull();
    await userEvent.click(boton);
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(alAbrir).toHaveBeenCalledTimes(1);
    const panel = screen.getByRole('region', { name: 'Notificaciones' });
    const items = within(panel).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain('Sin leer: Tu certificado de Uso correcto de EPP');
    expect(items[0]?.textContent).toContain('hace 1 h');
    expect(items[0]?.textContent).toContain('Vencimiento');
    expect(items[1]?.textContent).not.toContain('Sin leer');
    expect(items[1]?.textContent).toContain('hace 10 min');
  });

  it('sin no leídas, el botón no lleva el punto y «Marcar todo como leído» queda deshabilitado', async () => {
    const { container } = montar({ noLeidas: 0 });
    const boton = screen.getByRole('button', { name: 'Notificaciones' });
    expect(container.querySelector('.fs-campana__punto')).toBeNull();
    await userEvent.click(boton);
    const marcar = screen.getByRole('button', { name: 'Marcar todo como leído' });
    expect((marcar as HTMLButtonElement).disabled).toBe(true);
  });

  it('elegir una notificación sin leer la marca y cierra el panel; con enlace, es un enlace', async () => {
    const { alMarcarLeida, alMarcarTodas } = montar();
    await userEvent.click(screen.getByRole('button', { name: /Notificaciones/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Marcar todo como leído' }));
    expect(alMarcarTodas).toHaveBeenCalledTimes(1);
    const enlace = screen.getByRole('link', { name: /Uso correcto de EPP/ });
    expect(enlace.getAttribute('href')).toBe('/mis-cursos');
    enlace.addEventListener('click', (e) => {
      e.preventDefault();
    });
    await userEvent.click(enlace);
    expect(alMarcarLeida).toHaveBeenCalledWith('n1');
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).toBeNull();
  });

  it('una ya leída no se vuelve a marcar', async () => {
    const { alMarcarLeida } = montar();
    await userEvent.click(screen.getByRole('button', { name: /Notificaciones/ }));
    await userEvent.click(screen.getByRole('button', { name: /Trabajo en altura/ }));
    expect(alMarcarLeida).not.toHaveBeenCalled();
  });

  it('Escape cierra el panel y devuelve el foco al botón; un clic fuera también lo cierra', async () => {
    montar();
    const boton = screen.getByRole('button', { name: /Notificaciones/ });
    await userEvent.click(boton);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).toBeNull();
    expect(document.activeElement).toBe(boton);
    await userEvent.click(boton);
    await userEvent.click(document.body);
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).toBeNull();
  });

  it('muestra «Cargando…», el error o «No tienes notificaciones.»', async () => {
    const { rerender } = montar({ notificaciones: null });
    await userEvent.click(screen.getByRole('button', { name: /Notificaciones/ }));
    expect(screen.getByRole('status').textContent).toBe('Cargando…');
    rerender(
      <CampanaNotificaciones
        notificaciones={[]}
        noLeidas={0}
        alMarcarLeida={vi.fn()}
        alMarcarTodas={vi.fn()}
      />,
    );
    expect(screen.getByText('No tienes notificaciones.')).toBeTruthy();
    rerender(
      <CampanaNotificaciones
        notificaciones={[]}
        noLeidas={0}
        error="No pudimos cargar tus notificaciones."
        alMarcarLeida={vi.fn()}
        alMarcarTodas={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('No pudimos cargar tus notificaciones.');
  });

  it('WCAG 2.1 AA: sin violaciones de axe con el panel cerrado y abierto', async () => {
    const { container } = montar();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: /Notificaciones/ }));
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('etiquetas y tiempos como en el prototipo', () => {
    expect(etiquetaDeTipo('vencimiento')).toEqual({ texto: 'Vencimiento', tono: 'error' });
    expect(etiquetaDeTipo('otro')).toEqual({ texto: 'Aviso', tono: 'neutro' });
    expect(haceCuanto(hace(0), ahora)).toBe('ahora');
    expect(haceCuanto(hace(10), ahora)).toBe('hace 10 min');
    expect(haceCuanto(hace(60), ahora)).toBe('hace 1 h');
    expect(haceCuanto(hace(26 * 60), ahora)).toBe('ayer');
    expect(haceCuanto('2026-12-01T15:00:00Z', ahora)).toMatch(/^1 dic/);
  });
});

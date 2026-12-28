import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ponerMarca } from '../../../lib/marca';
import type { ConfiguracionRepaso, ResultadosRepaso } from './api';
import { ContenidoRepasos } from './pantalla-repasos';
import { CalendarioRepasos } from './vista-repaso';

// T-160 (#601): configuración y resultados (RN-RPS-01, RN-RPS-02 y RN-RPS-07; CP-RPS-01, 02 y 05).

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
});

const INICIAL: ConfiguracionRepaso = {
  activo: true,
  dias: [7, 30, 90],
  preguntas: 3,
  alcance: 'todos',
  curso_ids: [],
  plazo_dias: 7,
  avisar_correo: true,
  origen: 'aseguradora',
  general: false,
  actualizado_en: null,
  empresas_con_propia: 0,
  cursos: [
    { id: 'c1', titulo: 'Bloqueo y etiquetado', alto_riesgo: true },
    { id: 'c2', titulo: 'Ergonomía', alto_riesgo: false },
  ],
};
const cifras = { enviados: 4, respondidos: 3, pendientes: 1, no_respondidos: 0, aciertos_pct: 50 };
const RESULTADOS: ResultadosRepaso = {
  periodo_dias: 90,
  resumen: cifras,
  cursos: [{ ...cifras, curso: { id: 'c1', titulo: 'Bloqueo y etiquetado' } }],
  mas_falladas: [
    {
      pregunta_id: 'p1',
      curso: 'Bloqueo y etiquetado',
      enunciado: '¿Quién retira el candado?',
      explicacion: 'Solo quien lo puso.',
      respuestas: 3,
      fallas: 2,
    },
  ],
};

function api(config = INICIAL, resultados = RESULTADOS) {
  const pedidos: { metodo: string; cuerpo: Partial<ConfiguracionRepaso> }[] = [];
  let vigente = config;
  vi.stubGlobal('fetch', (url: string, o: RequestInit = {}) => {
    const metodo = o.method ?? 'GET';
    if (url.endsWith('/repasos/resultados')) {
      return Promise.resolve(new Response(JSON.stringify(resultados), { status: 200 }));
    }
    // La renovación de la sesión no es un cambio de la configuración.
    if (!url.endsWith('/repasos/configuracion')) {
      return Promise.resolve(new Response('{}', { status: 401 }));
    }
    if (metodo !== 'GET') {
      const cuerpo =
        typeof o.body === 'string' ? (JSON.parse(o.body) as Partial<ConfiguracionRepaso>) : {};
      pedidos.push({ metodo, cuerpo });
      vigente =
        metodo === 'DELETE' ? INICIAL : { ...vigente, ...cuerpo, origen: 'empresa' as const };
    }
    return Promise.resolve(new Response(JSON.stringify(vigente), { status: 200 }));
  });
  return pedidos;
}
const grupo = (nombre: string) => within(screen.getByRole('group', { name: nombre }));

describe('Repasos (T-160 #601)', () => {
  it('RN-RPS-01: la empresa ajusta la suya y vuelve a la general', async () => {
    const pedidos = api();
    render(<ContenidoRepasos configura />);
    expect(await screen.findByText('Tu empresa sigue la configuración general.')).toBeTruthy();
    const guardar = screen.getByRole('button', { name: 'Guardar cambios' });
    expect(guardar.hasAttribute('disabled')).toBe(true);
    fireEvent.click(grupo('Preguntas por repaso').getByRole('button', { name: '5' }));
    fireEvent.click(grupo('Plazo para responder').getByRole('button', { name: '15 días' }));
    fireEvent.click(guardar);
    expect(await screen.findByText('Tu empresa tiene su propia configuración.')).toBeTruthy();
    expect(pedidos[0]).toMatchObject({
      metodo: 'PUT',
      cuerpo: { preguntas: 5, plazo_dias: 15, dias: [7, 30, 90], curso_ids: [] },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Usar la general' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Usar la general' }),
    );
    await waitFor(() => {
      expect(pedidos[1]?.metodo).toBe('DELETE');
    });
    expect(
      grupo('Preguntas por repaso').getByRole('button', { name: '3' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('RN-RPS-02: días de 1 a 365, sin repetir y al menos uno', async () => {
    const pedidos = api();
    render(<ContenidoRepasos configura />);
    const dia = await screen.findByLabelText('Días del nuevo repaso');
    const agregar = (valor: string) => {
      fireEvent.change(dia, { target: { value: valor } });
      fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    };
    for (const malo of ['366', '0', '2.5', 'x', '']) {
      agregar(malo);
      expect(screen.getByRole('alert').textContent).toContain('Escribe un número de 1 a 365.');
    }
    agregar('7');
    expect(screen.getByRole('alert').textContent).toContain('Ese día ya está en la lista.');
    agregar('1');
    expect(screen.queryByRole('alert')).toBeNull();
    for (const d of ['7 días', '30 días', '90 días'])
      fireEvent.click(screen.getByRole('button', { name: `Quitar ${d}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Quitar 1 día' }));
    expect(screen.getByRole('alert').textContent).toContain('Debe quedar al menos un repaso.');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => {
      expect(pedidos[0]?.cuerpo.dias).toEqual([1]);
    });
  });

  it('RN-RPS-02: «Los que elija» pide al menos un curso', async () => {
    const pedidos = api();
    render(<ContenidoRepasos configura />);
    await screen.findByLabelText('Días del nuevo repaso');
    fireEvent.click(screen.getByRole('button', { name: 'Solo alto riesgo' }));
    expect(screen.getByText('1 de 2 cursos: Bloqueo y etiquetado.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Los que elija' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(screen.getByText('Elige al menos un curso.')).toBeTruthy();
    expect(pedidos).toHaveLength(0);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ergonomía' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => {
      expect(pedidos[0]?.cuerpo).toMatchObject({ alcance: 'elegidos', curso_ids: ['c2'] });
    });
  });

  it('la general dice cuántas empresas tienen la suya; desactivado, no muestra repasos', async () => {
    api({ ...INICIAL, general: true, empresas_con_propia: 1 });
    render(<ContenidoRepasos configura />);
    expect(await screen.findByText(/menos 1 que tiene la suya/)).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Repaso activado' }));
    expect(screen.getByText('Sin repasos')).toBeTruthy();
  });

  it('T-177: la general concuerda con «empresas» y, en SANNA, con «planes»', async () => {
    const general = { ...INICIAL, general: true, empresas_con_propia: 0 };
    api(general);
    const { unmount } = render(<ContenidoRepasos configura />);
    expect(await screen.findByText(/todas las empresas. Cada una puede ajustar/)).toBeTruthy();
    unmount();
    ponerMarca('sanna');
    render(<ContenidoRepasos configura />);
    expect(await screen.findByText(/todos los planes. Cada uno puede ajustar/)).toBeTruthy();
    ponerMarca(null);
  });

  it('RN-RPS-07: el supervisor ve solo los resultados y qué reforzar en la charla', async () => {
    api();
    render(<ContenidoRepasos configura={false} />);
    const charla = await screen.findByRole('region', { name: 'Para reforzar en la charla' });
    expect(charla.textContent).toContain('¿Quién retira el candado?');
    expect(charla.textContent).toContain('Fallaron 2 de 3');
    expect(charla.textContent).toContain('Solo quien lo puso.');
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('sin repasos lo explica', async () => {
    api(INICIAL, {
      ...RESULTADOS,
      resumen: { ...cifras, enviados: 0 },
      cursos: [],
      mas_falladas: [],
    });
    render(<ContenidoRepasos configura={false} />);
    expect(await screen.findByText(/Todavía no hay repasos/)).toBeTruthy();
  });

  it('el calendario suma los días y el plazo a la fecha de hoy', () => {
    render(<CalendarioRepasos valores={INICIAL} hoy={new Date('2026-12-25T15:00:00Z')} />);
    const [, primero] = screen.getAllByRole('listitem');
    expect(primero?.textContent).toMatch(/Día 7.*1 ene\.? 2027.*8 ene\.? 2027/);
  });
});

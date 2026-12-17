import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFalsa, EMPRESA_CLIENTE, portalesPedidos } from '../../../pruebas/consola-falsa';
import type { Resultados } from './api';
import { PantallaEncuestas } from './pantalla-encuestas';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/consola-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
  portalesPedidos.length = 0;
});

/** Resultados como los entrega la API al admin de aseguradora: sin comentarios (decisión #58). */
const RESULTADOS: Resultados = {
  empresa: { id: EMPRESA_CLIENTE, razon_social: 'Constructora Andina S.A.C.' },
  periodo: { desde: null, hasta: null },
  envios: 10,
  respondidas: 10,
  tasa_respuesta: 100,
  nps: {
    nps: 30,
    promotores: 5,
    pasivos: 3,
    detractores: 2,
    total: 10,
    pct_promotores: 50,
    pct_pasivos: 30,
    pct_detractores: 20,
  },
  satisfaccion: 4.2,
  categorias: [
    {
      categoria_id: 'k1',
      nombre: 'Contenido',
      promedio: 4.2,
      preguntas: 2,
      respuestas: 10,
      porcentaje: 84,
    },
  ],
  cursos: [],
  comentarios_total: 1,
  comentarios: null,
  whatsapp: { texto: 'Resultados', url: 'https://wa.me/?text=Resultados' },
};

const rutas = {
  '/encuestas/resultados': RESULTADOS,
  'POST /encuestas/informe': {
    id: 'i1',
    tipo: 'informe_encuesta_pdf',
    estado: 'lista',
    url: null,
    archivo: 'informe.pdf',
  },
};

describe('Consola › Clientes › Encuestas (T-70 #411, RN-ENC-11)', () => {
  it('CP-ENC-12 y CP-ENC-13: resultados de la empresa con NPS, sin comentarios, Configuración ni WhatsApp', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaEncuestas empresaId={EMPRESA_CLIENTE} encabezado={<p>Encabezado</p>} />);
    expect(await screen.findByText('+30')).toBeTruthy();
    expect(portalesPedidos).toContain('consola');
    expect(screen.getByText('Encabezado')).toBeTruthy();
    const get = llamadas.find((l) => l.url.startsWith('/v1/encuestas/resultados'));
    expect(new URL(get?.url ?? '', 'http://x').searchParams.get('empresa_id')).toBe(
      EMPRESA_CLIENTE,
    );
    expect(screen.getByText('Promedio por categoría')).toBeTruthy();
    expect(screen.queryByText('Comentarios recientes')).toBeNull();
    expect(screen.queryByRole('button', { name: /Configuración/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Enviar por WhatsApp/ })).toBeNull();
    // Aunque el perfil tuviera `encuesta.configurar`, la consola no pide la configuración.
    expect(llamadas.some((l) => l.url.startsWith('/v1/encuestas/actual'))).toBe(false);
    expect(llamadas.some((l) => l.url.startsWith('/v1/encuestas/categorias'))).toBe(false);
  });

  it('CP-ENC-09: «⬇ Informe PDF» se pide con la empresa del cliente', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaEncuestas empresaId={EMPRESA_CLIENTE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Informe PDF/ }));
    await waitFor(() => {
      expect(llamadas.some((l) => l.metodo === 'POST' && l.url.startsWith('/v1/encuestas'))).toBe(
        true,
      );
    });
    expect(
      llamadas.find((l) => l.metodo === 'POST' && l.url.startsWith('/v1/encuestas'))?.cuerpo,
    ).toEqual({
      empresa_id: EMPRESA_CLIENTE,
    });
    expect(await screen.findByText(/El informe está listo/)).toBeTruthy();
  });
});

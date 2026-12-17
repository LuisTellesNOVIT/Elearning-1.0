import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFalsa, EMPRESA_CLIENTE, portalesPedidos } from '../../../pruebas/consola-falsa';
import type { EmpresaConfiguracion } from './api';
import { PantallaPersonalizacion } from './pantalla-personalizacion';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/consola-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
  portalesPedidos.length = 0;
});

const EMPRESA: EmpresaConfiguracion = {
  id: EMPRESA_CLIENTE,
  razon_social: 'Empresa Andina S.A.C.',
  nombre_portal: 'Andina',
  nombre_visible: 'Andina',
  logo_url: 'https://almacen.test/logo.png?firma=1',
  nota_minima: 14,
  vigencia_certificado_meses: 12,
  alerta_vencimiento_dias: 30,
};

const ruta = `/empresas/${EMPRESA_CLIENTE}`;

describe('Consola › Clientes › Personalización (T-72 #413, RN-ORG-07, P-141 #269)', () => {
  it('CP-ORG-14: el admin de aseguradora cambia la nota mínima de la empresa a 15.0 con PATCH /empresas/{id}', async () => {
    const llamadas = apiFalsa({
      [ruta]: EMPRESA,
      [`PATCH ${ruta}`]: { ...EMPRESA, nota_minima: 15 },
    });
    render(<PantallaPersonalizacion empresaId={EMPRESA_CLIENTE} encabezado={<p>Encabezado</p>} />);
    const nota = await screen.findByLabelText('Nota mínima aprobatoria');
    expect(portalesPedidos).toContain('consola');
    expect(screen.getByText('Encabezado')).toBeTruthy();
    expect(llamadas.some((l) => l.metodo === 'GET' && l.url === `/v1${ruta}`)).toBe(true);
    fireEvent.change(nota, { target: { value: '15.0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Se guardaron los cambios.')).toBeTruthy();
    const patch = llamadas.find((l) => l.metodo === 'PATCH');
    expect(patch?.url).toBe(`/v1${ruta}`);
    expect(patch?.cuerpo).toEqual({
      nombre_portal: 'Andina',
      nota_minima: 15,
      vigencia_certificado_meses: 12,
      alerta_vencimiento_dias: 30,
    });
  });

  it('RN-ORG-07 (P-141): sin subir logo; «Quitar logo» lo guarda en null', async () => {
    const llamadas = apiFalsa({
      [ruta]: EMPRESA,
      [`PATCH ${ruta}`]: { ...EMPRESA, logo_url: null },
    });
    render(<PantallaPersonalizacion empresaId={EMPRESA_CLIENTE} />);
    await screen.findByLabelText('Nota mínima aprobatoria');
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText('Cambiar logo')).toBeNull();
    expect(screen.queryByText('Subir logo')).toBeNull();
    expect(screen.getByText(/El logo lo sube la empresa desde su portal/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar logo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => {
      expect(llamadas.some((l) => l.metodo === 'PATCH')).toBe(true);
    });
    expect(llamadas.find((l) => l.metodo === 'PATCH')?.cuerpo).toMatchObject({
      logo_recurso_id: null,
    });
    expect(await screen.findByText('Sin logo')).toBeTruthy();
    // Nunca pide una subida de recurso (POST /recursos/subidas es solo AE SA).
    expect(llamadas.some((l) => l.url.startsWith('/v1/recursos'))).toBe(false);
  });

  it('CP-ORG-14: una empresa fuera del alcance muestra el 404 de la API', async () => {
    apiFalsa({});
    render(<PantallaPersonalizacion empresaId={EMPRESA_CLIENTE} />);
    expect(await screen.findByText('No encontramos lo que buscas.')).toBeTruthy();
    expect(screen.queryByLabelText('Nota mínima aprobatoria')).toBeNull();
  });
});

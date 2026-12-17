import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFalsa, EMPRESA_CLIENTE, portalesPedidos } from '../../../pruebas/consola-falsa';
import type { Kit, ListaSolicitudes, ListaTrabajadores, Resumen } from './api';
import { PantallaActivacion } from './pantalla-activacion';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/consola-falsa'));
vi.mock('../../../lib/sesion', () => ({
  tokenVigente: () => Promise.resolve({ token: 'token-de-prueba', tokens: {} }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  portalesPedidos.length = 0;
});

const RESUMEN: Resumen = {
  empresa_id: EMPRESA_CLIENTE,
  empresa: 'Empresa Andina S.A.C.',
  poliza: 'SCTR-0001',
  enlace: 'https://escuela.test/a/ANDINA',
  activados: 41,
  total: 48,
  porcentaje: 85,
  pendientes: 7,
  sello: {
    estado: 'otorgado',
    otorgado_en: '2026-12-01T15:00:00.000Z',
    dias_bajo_umbral: 0,
    faltan: 0,
    texto: 'Capacitación SST al día',
  },
  embudo: { planilla: 48, activados: 41, curso_base_aprobado: 30, certificados: 30 },
  curso_base: 'Inducción SST',
  curso_base_id: 'c1',
  canales: [{ canal: 'enlace_empresa', etiqueta: 'Enlace', cantidad: 41 }],
  solicitudes_pendientes: 1,
  recordatorio: 'Faltan 7 trabajadores por activar.',
  solo_sedes: false,
};

const TRABAJADORES: ListaTrabajadores = {
  datos: [
    {
      usuario_id: 'u1',
      nombre: 'Juan Quispe Mamani',
      tipo_documento: 'dni',
      nro_documento: '45781236',
      cargo: 'Soldador',
      sede: 'Planta Lima',
      estado: 'bloqueado',
      estado_etiqueta: 'Bloqueado',
      canal: null,
      tiene_correo: false,
    },
  ],
  total: 1,
  page: 1,
  por_pagina: 20,
  conteos: { sin_activar: 0, bloqueado: 1, charla: 0, en_curso: 0, aprobado: 0 },
};

const SOLICITUDES: ListaSolicitudes = {
  datos: [
    {
      id: 's1',
      nombre: 'Carla Rojas',
      tipo_documento: 'dni',
      nro_documento: '70123456',
      cargo: 'Ayudante',
      sede: 'Planta Lima',
      correo: 'carla.rojas@example.com',
      estado: 'pendiente',
      inclusion_sctr: 'pendiente',
      creado_en: '2026-12-10T15:00:00.000Z',
      vence_en: '2026-12-17T15:00:00.000Z',
      motivo_rechazo: null,
      usuario_id: null,
      puede_reenviar: false,
    },
  ],
  pendientes: 1,
  // Aunque la API dijera que sí, la consola no ofrece aprobar.
  puede_resolver: true,
};

const KIT: Kit = {
  empresa: 'Empresa Andina S.A.C.',
  poliza: 'SCTR-0001',
  enlace: 'https://escuela.test/a/ANDINA',
  mensaje: 'Actívate en la Escuela de Prevención.',
  qr_svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  trabajadores: 48,
};

const rutas = {
  '/activacion/resumen': RESUMEN,
  '/activacion/trabajadores': TRABAJADORES,
  '/activacion/solicitudes': SOLICITUDES,
  '/activacion/kit': KIT,
};

const conEmpresa = (url: string | undefined) =>
  new URL(url ?? '', 'http://x').searchParams.get('empresa_id');

describe('Consola › Clientes › Activación en solo lectura (T-72 #413)', () => {
  it('CP-ACT-35 y CP-ACT-14: resumen con sello de la empresa del cliente, sin modo charla', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaActivacion empresaId={EMPRESA_CLIENTE} encabezado={<p>Encabezado</p>} />);
    expect(await screen.findByText('Capacitación SST al día')).toBeTruthy();
    expect(portalesPedidos).toContain('consola');
    expect(screen.getByText('Encabezado')).toBeTruthy();
    expect(conEmpresa(llamadas.find((l) => l.url.includes('/resumen'))?.url)).toBe(EMPRESA_CLIENTE);
    expect(screen.getByText('1 solicitud de acceso sin aprobar')).toBeTruthy();
    // Aunque el perfil tenga `charla.gestionar`, la consola no muestra el modo charla.
    expect(screen.queryByRole('tab', { name: 'Modo charla' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Kit de arranque' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copiar recordatorio para WhatsApp' })).toBeNull();
  });

  it('RN-SEG-08: la planilla sin «Desbloquear» ni «Reenviar enlace»', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaActivacion empresaId={EMPRESA_CLIENTE} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^Trabajadores/ }));
    expect(await screen.findByText('Juan Quispe Mamani')).toBeTruthy();
    expect(conEmpresa(llamadas.find((l) => l.url.includes('/trabajadores'))?.url)).toBe(
      EMPRESA_CLIENTE,
    );
    expect(screen.queryByRole('button', { name: /Desbloquear/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Reenviar enlace/ })).toBeNull();
  });

  it('RN-ACT-10: solicitudes sin aprobar, sin «Aprobar» ni «Rechazar»', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaActivacion empresaId={EMPRESA_CLIENTE} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^Solicitudes de acceso/ }));
    const fila = (await screen.findByText('Carla Rojas')).closest('li');
    expect(fila).not.toBeNull();
    expect(within(fila as HTMLElement).getByText('Pendiente')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rechazar' })).toBeNull();
    expect(conEmpresa(llamadas.find((l) => l.url.includes('/solicitudes'))?.url)).toBe(
      EMPRESA_CLIENTE,
    );
    expect(llamadas.every((l) => l.metodo === 'GET')).toBe(true);
  });

  it('RN-ACT-14: «Reporte SUNAFIL» y «Excel» piden el reporte de la empresa', async () => {
    const llamadas = apiFalsa(rutas);
    URL.createObjectURL = vi.fn(() => 'blob:reporte');
    URL.revokeObjectURL = vi.fn();
    render(<PantallaActivacion empresaId={EMPRESA_CLIENTE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reporte SUNAFIL' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excel' }));
    await waitFor(() => {
      expect(llamadas.filter((l) => l.url.includes('/reportes/cumplimiento-sunafil'))).toHaveLength(
        2,
      );
    });
    const reportes = llamadas
      .filter((l) => l.url.includes('/reportes/cumplimiento-sunafil'))
      .map((l) => new URL(l.url, 'http://x').searchParams);
    expect(reportes.map((p) => p.get('empresa_id'))).toEqual([EMPRESA_CLIENTE, EMPRESA_CLIENTE]);
    expect(reportes.map((p) => p.get('formato')).sort()).toEqual(['pdf', 'xlsx']);
  });
});

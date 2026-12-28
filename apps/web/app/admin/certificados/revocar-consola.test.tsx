import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccionesPortal, Perfil } from '../../../components/portal-con-sesion';
import { PantallaDetalleCliente } from '../../(portales)/consola/clientes/[id]/pantalla-detalle';
import type { CertificadoAdmin, ListaCertificados } from './api';
import { PantallaCertificadosAdmin } from './pantalla-certificados';

/**
 * T-71 (#412, decisión #45): Consola › Clientes › Certificados con una API falsa. La lista pide
 * `empresa_id`, el superadmin revoca con motivo de 10 a 500 caracteres (RN-CER-06, CP-CER-06) y
 * solo un vigente o por vencer muestra «Revocar» (08 · Certificado). El admin de empresa no ve
 * «Revocar» y el enlace del detalle del cliente es solo del superadmin.
 */

const perfil = vi.hoisted(() => ({ actual: null as Perfil | null }));

vi.mock('../../../components/portal-con-sesion', () => ({
  PortalConSesion: ({ children }: { children: (p: Perfil, a: AccionesPortal) => ReactNode }) => {
    if (perfil.actual === null) throw new Error('Falta el perfil de la prueba.');
    return (
      <>
        {children(perfil.actual, {
          actualizarEmpresa: () => undefined,
          cerrarSesion: () => undefined,
          actualizarFoto: () => undefined,
        })}
      </>
    );
  },
}));

// jsdom no implementa scrollIntoView.
const desplazar = vi.fn();
Element.prototype.scrollIntoView = desplazar;

afterEach(() => {
  desplazar.mockClear();
  vi.unstubAllGlobals();
  perfil.actual = null;
});

const EMPRESA = '00000000-0000-4000-8000-0000000000aa';
const MOTIVO = 'Emitido por error en la carga';

const base = {
  id: '',
  nombres: 'Soporte',
  apellido_paterno: 'NOVIT',
  portal: 'consola' as const,
  debe_cambiar_password: false,
  empresa: null,
};
const superadmin: Perfil = {
  ...base,
  id: '00000000-0000-4000-8000-000000000010',
  roles: ['superadmin'],
  permisos: ['certificado.ver', 'certificado.revocar', 'empresa.suspender'],
};
const adminAseguradora: Perfil = {
  ...base,
  id: '00000000-0000-4000-8000-000000000011',
  nombres: 'Lucía',
  roles: ['admin_aseguradora'],
  permisos: [],
};
const adminEmpresa: Perfil = {
  ...base,
  id: '00000000-0000-4000-8000-000000000012',
  nombres: 'María',
  portal: 'admin',
  roles: ['admin_empresa'],
  permisos: ['certificado.ver'],
};

function cert(codigo: string, estado: CertificadoAdmin['estado']['codigo']): CertificadoAdmin {
  const etiquetas = {
    vigente: 'Vigente',
    por_vencer: 'Por vencer',
    vencido: 'Vencido',
    revocado: 'Revocado',
  };
  return {
    id: `id-${codigo}`,
    codigo,
    estado: { codigo: estado, etiqueta: etiquetas[estado] },
    trabajador: {
      id: 'u1',
      nombre: 'Norma Quispe Huamán',
      tipo_documento: 'dni',
      nro_documento: '43097281',
    },
    sede: { id: 's1', nombre: 'Planta Lima' },
    empresa: { id: EMPRESA, nombre: 'Constructora Andina S.A.C.' },
    curso: { id: 'c1', codigo: 'SST', titulo: 'Seguridad y Salud en el Trabajo' },
    nota: 16,
    emitido_en: '2026-03-10',
    vence_en: '2027-03-10',
    descargable: estado !== 'revocado',
    enlace_verificacion: `/verificar/${codigo}`,
  };
}

function lista(datos: CertificadoAdmin[]): ListaCertificados {
  return {
    datos,
    total: datos.length,
    page: 1,
    por_pagina: 50,
    estados: [{ estado: 'todos', etiqueta: 'Todos', cantidad: datos.length }],
    cursos: [],
    sedes: [],
  };
}

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });

interface Llamada {
  url: string;
  metodo: string;
  cuerpo: unknown;
}

/** API falsa: GET /certificados responde `listas` en orden; POST …/revocar, `revocacion`. */
function api(listas: ListaCertificados[], revocacion?: { estado: number; cuerpo: unknown }) {
  const llamadas: Llamada[] = [];
  let i = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((entrada: RequestInfo | URL, opciones: RequestInit = {}) => {
      const url =
        typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
      const metodo = opciones.method ?? 'GET';
      llamadas.push({
        url,
        metodo,
        cuerpo: typeof opciones.body === 'string' ? JSON.parse(opciones.body) : undefined,
      });
      if (metodo === 'POST' && url.endsWith('/revocar') && revocacion !== undefined) {
        return Promise.resolve(json(revocacion.estado, revocacion.cuerpo));
      }
      if (url.startsWith('/v1/certificados?')) {
        const r = listas[Math.min(i, listas.length - 1)];
        i += 1;
        return Promise.resolve(json(200, r));
      }
      return Promise.resolve(json(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No' } }));
    }),
  );
  return llamadas;
}

const fila = (codigo: string) => {
  const el = document.querySelector(`tr[data-certificado="${codigo}"]`);
  if (!(el instanceof HTMLElement)) throw new Error(`Sin fila ${codigo}`);
  return el;
};

describe('T-71 #412 · Consola › Clientes › Certificados', () => {
  it('CP-CER-15: pide GET /certificados con empresa_id y no repite la empresa en cada fila', async () => {
    perfil.actual = superadmin;
    const llamadas = api([lista([cert('FS-SST-2026-AAAA0001', 'vigente')])]);
    render(<PantallaCertificadosAdmin empresaId={EMPRESA} />);
    await screen.findByText('Seguridad y Salud en el Trabajo');
    const url = new URL(
      llamadas.find((l) => l.url.startsWith('/v1/certificados'))?.url ?? '',
      'http://x',
    );
    expect(url.pathname).toBe('/v1/certificados');
    expect(url.searchParams.get('empresa_id')).toBe(EMPRESA);
    expect(screen.queryByText(/Constructora Andina/)).toBeNull();
    expect(screen.getByRole('link', { name: '← Volver al cliente' }).getAttribute('href')).toBe(
      `/consola/clientes/${EMPRESA}`,
    );
  });

  it('RN-CER-06 / 08: «Revocar» solo en vigente y por vencer', async () => {
    perfil.actual = superadmin;
    api([
      lista([
        cert('FS-A-1', 'vigente'),
        cert('FS-B-2', 'por_vencer'),
        cert('FS-C-3', 'vencido'),
        cert('FS-D-4', 'revocado'),
      ]),
    ]);
    render(<PantallaCertificadosAdmin empresaId={EMPRESA} />);
    await waitFor(() => {
      expect(document.querySelectorAll('tr[data-certificado]')).toHaveLength(4);
    });
    const revocar = (codigo: string) =>
      within(fila(codigo)).queryByRole('button', {
        name: new RegExp(`^Revocar el certificado ${codigo}`),
      });
    expect(revocar('FS-A-1')).not.toBeNull();
    expect(revocar('FS-B-2')).not.toBeNull();
    expect(revocar('FS-C-3')).toBeNull();
    expect(revocar('FS-D-4')).toBeNull();
  });

  it('CP-CER-06 / RN-CER-06: sin motivo (o con menos de 10 caracteres) no llama a la API', async () => {
    perfil.actual = superadmin;
    const llamadas = api([lista([cert('FS-A-1', 'vigente')])]);
    render(<PantallaCertificadosAdmin empresaId={EMPRESA} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Revocar el certificado FS-A-1/ }));
    const motivo = await screen.findByLabelText('Motivo *');
    // Al abrirlo se ve el formulario entero, no solo el campo con el foco.
    expect(desplazar.mock.contexts).toEqual([motivo.closest('form')]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar revocación' }));
    expect(await screen.findByText('Escribe el motivo de la revocación.')).toBeTruthy();
    fireEvent.change(motivo, { target: { value: '  corto   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar revocación' }));
    expect(screen.getByText('Escribe el motivo de la revocación.')).toBeTruthy();
    expect(motivo.getAttribute('aria-invalid')).toBe('true');
    expect(motivo.getAttribute('maxlength')).toBe('500');
    expect(llamadas.filter((l) => l.url.endsWith('/revocar'))).toHaveLength(0);
  });

  it('CP-CER-06 / RN-CER-06: con motivo revoca, avisa y recarga la lista', async () => {
    perfil.actual = superadmin;
    const llamadas = api(
      [lista([cert('FS-A-1', 'vigente')]), lista([cert('FS-A-1', 'revocado')])],
      {
        estado: 200,
        cuerpo: {
          id: 'id-FS-A-1',
          codigo: 'FS-A-1',
          estado: { codigo: 'revocado', etiqueta: 'Revocado' },
        },
      },
    );
    render(<PantallaCertificadosAdmin empresaId={EMPRESA} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Revocar el certificado FS-A-1/ }));
    fireEvent.change(await screen.findByLabelText('Motivo *'), {
      target: { value: `  ${MOTIVO}  ` },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar revocación' }));
    expect(await screen.findByText('Revocamos el certificado FS-A-1.')).toBeTruthy();
    const post = llamadas.find((l) => l.url.endsWith('/revocar'));
    expect(post?.url).toBe('/v1/certificados/id-FS-A-1/revocar');
    expect(post?.cuerpo).toEqual({ motivo: MOTIVO });
    await waitFor(() => {
      expect(within(fila('FS-A-1')).getByText('Revocado')).toBeTruthy();
    });
    expect(screen.queryByLabelText('Motivo *')).toBeNull();
    expect(llamadas.filter((l) => l.url.startsWith('/v1/certificados?'))).toHaveLength(2);
  });

  it('08 · Certificado: un 409 TRANSICION_INVALIDA muestra el mensaje de la API', async () => {
    perfil.actual = superadmin;
    api([lista([cert('FS-A-1', 'vigente')])], {
      estado: 409,
      cuerpo: {
        error: {
          codigo: 'TRANSICION_INVALIDA',
          mensaje: 'No se puede pasar de vencido a revocado.',
        },
      },
    });
    render(<PantallaCertificadosAdmin empresaId={EMPRESA} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Revocar el certificado FS-A-1/ }));
    fireEvent.change(await screen.findByLabelText('Motivo *'), { target: { value: MOTIVO } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar revocación' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se puede pasar de vencido a revocado.',
    );
    expect(screen.getByLabelText('Motivo *')).toBeTruthy();
  });

  it('RN-CER-06: el admin de empresa en su portal no ve «Revocar» ni manda empresa_id', async () => {
    perfil.actual = adminEmpresa;
    const llamadas = api([lista([cert('FS-A-1', 'vigente')])]);
    render(<PantallaCertificadosAdmin />);
    await screen.findByText('Seguridad y Salud en el Trabajo');
    expect(screen.queryByRole('button', { name: /^Revocar/ })).toBeNull();
    const pedida = llamadas.find((l) => l.url.startsWith('/v1/certificados'))?.url ?? '';
    expect(new URL(pedida, 'http://x').searchParams.has('empresa_id')).toBe(false);
    expect(screen.queryByRole('link', { name: '← Volver al cliente' })).toBeNull();
  });
});

describe('T-71 #412 · enlace «Certificados» en el detalle del cliente', () => {
  const detalle = {
    id: EMPRESA,
    razon_social: 'Constructora Andina S.A.C.',
    ruc: '20512345678',
    rubro: 'construccion',
    origen: 'manual',
    estado: 'activa',
    creado_en: '2026-01-10T15:00:00Z',
    indicadores: {
      usuarios_activos: 10,
      usuarios_ingreso_30d: 5,
      porcentaje_ingreso_30d: 50,
      cumplimiento: { porcentaje: 80, cumplen: 8, asignados: 10 },
    },
    admins: [],
    poliza_vigente: null,
    puede_nombrar_admin: false,
  };

  function apiDetalle() {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json(200, detalle))),
    );
  }

  it('el superadmin ve el enlace a /consola/clientes/{id}/certificados', async () => {
    perfil.actual = superadmin;
    apiDetalle();
    render(<PantallaDetalleCliente id={EMPRESA} />);
    const enlace = await screen.findByRole('link', { name: 'Certificados' });
    expect(enlace.getAttribute('href')).toBe(`/consola/clientes/${EMPRESA}/certificados`);
  });

  it('el admin de aseguradora no ve el enlace', async () => {
    perfil.actual = adminAseguradora;
    apiDetalle();
    render(<PantallaDetalleCliente id={EMPRESA} />);
    await screen.findByRole('link', { name: 'Tablero' });
    expect(screen.queryByRole('link', { name: 'Certificados' })).toBeNull();
  });
});

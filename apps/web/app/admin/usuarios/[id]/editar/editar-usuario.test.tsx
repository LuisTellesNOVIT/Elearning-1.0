import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContenidoEditarUsuario } from './pantalla-editar-usuario';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/admin/usuarios/u1/editar',
}));

const rosa = {
  id: 'u1',
  empresa_id: 'e1',
  tipo_documento: 'dni',
  nro_documento: '45392423',
  nombres: 'Rosa',
  apellido_paterno: 'Huamán',
  apellido_materno: null,
  email: null,
  celular: '+51987001001',
  estado: 'activo',
  origen: 'manual',
  acepta_whatsapp: false,
  sede: { id: 's1', nombre: 'Planta Lima' },
  area: null,
  puesto: { id: 'p1', nombre: 'Soldador', nivel: 'operativo' },
  roles: [{ clave: 'trabajador', sede_id: null, aprueba_activacion: false }],
  ultimo_acceso: null,
  creado_en: '2026-12-01T15:00:00Z',
  puede_reenviar_invitacion: false,
  avance_pct: 72,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Editar usuario (T-138 #569)', () => {
  /** Responde los catálogos, el perfil y el PATCH; anota lo que se envió. */
  const conEdicion = (respuestaPatch: { estado: number; cuerpo: unknown }) => {
    const enviados: unknown[] = [];
    const json = (estado: number, cuerpo: unknown) =>
      Promise.resolve(
        new Response(JSON.stringify(cuerpo), {
          status: estado,
          headers: { 'content-type': 'application/json' },
        }),
      );
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, opciones?: RequestInit) => {
        if (opciones?.method === 'PATCH') {
          enviados.push(JSON.parse(opciones.body as string));
          return json(respuestaPatch.estado, respuestaPatch.cuerpo);
        }
        if (url.includes('/sedes')) return json(200, [{ id: 's1', nombre: 'Planta Lima' }]);
        if (url.includes('/areas')) return json(200, []);
        if (url.includes('/puestos'))
          return json(200, [{ id: 'p1', nombre: 'Soldador', nivel: 'operativo' }]);
        return json(200, { ...rosa, matriculas: [] });
      }),
    );
    return enviados;
  };

  it('CP-USR-13, T-138 (#569): asigna supervisor con sede y aprobación, y envía solo lo que cambió', async () => {
    const enviados = conEdicion({ estado: 200, cuerpo: rosa });
    render(<ContenidoEditarUsuario usuarioId="u1" />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Supervisor' }));
    fireEvent.change(await screen.findByLabelText(/Sede que supervisa/), {
      target: { value: 's1' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /Aprueba solicitudes/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await screen.findByText('Cambios guardados.');
    expect(enviados).toEqual([
      {
        roles: [
          { clave: 'trabajador' },
          { clave: 'supervisor', sede_id: 's1', aprueba_activacion: true },
        ],
      },
    ]);
  });

  it('RN-USR-03, T-138 (#569): muestra junto a los roles el motivo del rechazo', async () => {
    const mensaje = 'El rol supervisor solo se asigna a quien tiene correo verificado.';
    conEdicion({
      estado: 422,
      cuerpo: {
        error: {
          codigo: 'VALIDACION',
          mensaje: 'Revisa los datos.',
          fields: [{ campo: 'roles', codigo: 'RN-USR-03', mensaje }],
        },
      },
    });
    render(<ContenidoEditarUsuario usuarioId="u1" />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Supervisor' }));
    await screen.findByLabelText(/Sede que supervisa/);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText(mensaje)).toBeTruthy();
  });

  it('RN-USR-08, T-138 (#569): nadie cambia su propio rol', async () => {
    conEdicion({ estado: 200, cuerpo: rosa });
    render(<ContenidoEditarUsuario usuarioId="u1" esPropio />);
    expect(await screen.findByText('No puedes cambiar tu propio acceso.')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Supervisor' })).toBeNull();
  });
});

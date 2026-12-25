import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListaUsuariosAdmin } from '../lista-usuarios';
import { ContenidoPerfilUsuario } from './pantalla-perfil-usuario';

// T-81 (#436; P-178 #433, punto 5): «Avance» y «Ver perfil» en Usuarios (CP-USR-26, CP-USR-27).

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

const matricula = {
  id: 'm1',
  curso: { id: 'c1', titulo: 'SST' },
  estado: { codigo: 'por_vencer', etiqueta: 'Por vencer' },
  obligatorio: true,
  avance_pct: 100,
  nota_final: 16,
  fecha_limite: '2027-01-31',
  vence_en: '2027-02-01',
  certificado_revocado: false,
  recertificacion: { estado: { codigo: 'en_curso', etiqueta: 'En curso' }, avance_pct: 20 },
};

const responder = (estado: number, cuerpo: unknown) => {
  const espia = vi.fn(() =>
    Promise.resolve(
      new Response(JSON.stringify(cuerpo), {
        status: estado,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  vi.stubGlobal('fetch', espia);
  return espia;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Ver perfil (T-81 #436)', () => {
  it('CP-USR-26: muestra los datos, el avance y los cursos, sin acciones', async () => {
    responder(200, { ...rosa, matriculas: [matricula] });
    render(<ContenidoPerfilUsuario usuarioId="u1" />);
    expect(await screen.findByRole('heading', { name: 'Rosa Huamán' })).toBeTruthy();
    expect(screen.getByText('DNI 45392423')).toBeTruthy();
    expect(screen.getByText('Sin correo')).toBeTruthy();
    expect(
      screen
        .getByRole('progressbar', { name: 'Avance de Rosa Huamán' })
        .getAttribute('aria-valuenow'),
    ).toBe('72');
    const fila = within(screen.getByRole('table')).getByRole('row', { name: /SST/ });
    for (const texto of ['Por vencer', '16.0', '31/01/2027', '01/02/2027', 'Obligatorio']) {
      expect(within(fila).getByText(texto)).toBeTruthy();
    }
    expect(within(fila).getByText(/Recertificación: En curso · 20 %/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('CP-USR-26: sin cursos muestra «—» y el mensaje', async () => {
    responder(200, { ...rosa, avance_pct: null, matriculas: [] });
    render(<ContenidoPerfilUsuario usuarioId="u1" />);
    expect(await screen.findByText('Aún no tiene cursos asignados.')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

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
    render(<ContenidoPerfilUsuario usuarioId="u1" puedeEditar />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar usuario' }));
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
    render(<ContenidoPerfilUsuario usuarioId="u1" puedeEditar />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar usuario' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Supervisor' }));
    await screen.findByLabelText(/Sede que supervisa/);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText(mensaje)).toBeTruthy();
  });

  it('RN-USR-08, T-138 (#569): nadie cambia su propio rol', async () => {
    conEdicion({ estado: 200, cuerpo: rosa });
    render(<ContenidoPerfilUsuario usuarioId="u1" puedeEditar esPropio />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar usuario' }));
    expect(await screen.findByText('No puedes cambiar tu propio acceso.')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Supervisor' })).toBeNull();
  });

  it('CP-USR-27, RN-SEG-08: fuera del alcance muestra el 404 sin datos', async () => {
    responder(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' } });
    render(<ContenidoPerfilUsuario usuarioId="u9" />);
    expect((await screen.findByRole('alert')).textContent).toContain('El recurso no existe.');
    expect(screen.queryByText('Cargando perfil…')).toBeNull();
  });

  it('CP-USR-26, CP-USR-27: la lista trae «Avance» y «Ver perfil», también para el supervisor', async () => {
    responder(200, { datos: [rosa], total: 1, page: 1, por_pagina: 20 });
    render(<ListaUsuariosAdmin sedes={[]} areas={[]} puestos={[]} puedeGestionar={false} />);
    const enlace = await screen.findByRole('link', { name: /^Ver perfil\s*de Rosa Huamán$/ });
    expect(enlace.getAttribute('href')).toBe('/admin/usuarios/u1');
    expect(
      screen
        .getByRole('progressbar', { name: 'Avance de Rosa Huamán' })
        .getAttribute('aria-valuenow'),
    ).toBe('72');
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Desactivar/ })).toBeNull();
    });
  });
});

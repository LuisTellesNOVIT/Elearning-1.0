import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { asignarCursos } from './asignar-cursos';
import { desactivarEnLote, ListaUsuariosAdmin } from './lista-usuarios';

// T-77 (#422; P-175 #424): selección múltiple de Admin › Usuarios con «Asignar cursos»
// (POST /matriculas por curso; P-129 #235) y «Desactivar» uno por uno (RN-USR-06, RN-USR-08,
// RN-USR-09), y la columna «Último acceso».

const MENSAJE_RN_USR_09 =
  'La empresa debe tener al menos un admin activo. Nombra a otro admin antes de quitar este.';

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });

const usuario = (id: string, nombres: string, extra: Record<string, unknown> = {}) => ({
  id,
  empresa_id: 'e1',
  tipo_documento: 'dni',
  nro_documento: `4${id.padStart(7, '0')}`,
  nombres,
  apellido_paterno: 'Quispe',
  apellido_materno: null,
  email: null,
  celular: null,
  estado: 'activo',
  origen: 'manual',
  acepta_whatsapp: false,
  sede: null,
  area: null,
  puesto: null,
  roles: [{ clave: 'trabajador', sede_id: null, aprueba_activacion: false }],
  ultimo_acceso: null,
  avance_pct: null,
  creado_en: '2026-12-01T15:00:00Z',
  puede_reenviar_invitacion: false,
  ...extra,
});

type Manejador = (url: string, init: RequestInit | undefined) => Response | undefined;

function api(manejador: Manejador) {
  const espia = vi.fn((entrada: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    return Promise.resolve(manejador(url, init) ?? json(404, { error: { mensaje: 'No existe.' } }));
  });
  vi.stubGlobal('fetch', espia);
  return espia;
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Desactivar en lote (RN-USR-09, RN-USR-08)', () => {
  it('RN-USR-09: desactiva uno por uno, sigue tras un rechazo e informa el motivo', async () => {
    const llamadas: string[] = [];
    api((url) => {
      if (url.includes('/desactivar')) llamadas.push(url);
      if (url === '/v1/usuarios/a2/desactivar') {
        return json(409, { error: { codigo: 'CONFLICTO', mensaje: MENSAJE_RN_USR_09 } });
      }
      return json(200, {});
    });
    const r = await desactivarEnLote(
      new Map([
        ['a1', { nombre: 'Ana Ríos', estado: 'activo' as const }],
        ['a2', { nombre: 'María Fuentes', estado: 'activo' as const }],
        ['a3', { nombre: 'Luis Cano', estado: 'inactivo' as const }],
        ['a4', { nombre: 'José Soto', estado: 'invitado' as const }],
      ]),
    );
    // El inactivo no se envía; el rechazo de a2 no detiene a a4.
    expect(llamadas).toEqual([
      '/v1/usuarios/a1/desactivar',
      '/v1/usuarios/a2/desactivar',
      '/v1/usuarios/a4/desactivar',
    ]);
    expect(r).toEqual({
      desactivados: 2,
      rechazados: [{ nombre: 'María Fuentes', motivo: MENSAJE_RN_USR_09 }],
    });
  });

  it('RN-USR-08: la propia cuenta se rechaza con el mensaje de la API', async () => {
    api(() =>
      json(403, {
        error: { codigo: 'SIN_PERMISO', mensaje: 'No puedes cambiar tu propio acceso.' },
      }),
    );
    const r = await desactivarEnLote(
      new Map([['yo', { nombre: 'Yo', estado: 'activo' as const }]]),
    );
    expect(r.rechazados).toEqual([{ nombre: 'Yo', motivo: 'No puedes cambiar tu propio acceso.' }]);
  });
});

describe('Asignar cursos (CP-PRO-07, CP-PRO-12; P-129 #235)', () => {
  it('CP-PRO-12: un POST /matriculas por curso con todas las personas; omitidos con su motivo', async () => {
    const cuerpos: unknown[] = [];
    api((url, init) => {
      if (url !== '/v1/matriculas') return undefined;
      const cuerpo = JSON.parse(init?.body as string) as { curso_id: string };
      cuerpos.push(cuerpo);
      return json(201, {
        creadas: cuerpo.curso_id === 'c1' ? 1 : 2,
        matriculas: [],
        omitidas:
          cuerpo.curso_id === 'c1'
            ? [
                {
                  usuario_id: 'u2',
                  nombre: 'Rosa Quispe',
                  regla: 'RN-PRO-01',
                  motivo: 'Ya está matriculado en este curso.',
                },
              ]
            : [],
      });
    });
    const r = await asignarCursos(
      [
        { id: 'c1', titulo: 'EPP' },
        { id: 'c2', titulo: 'Trabajos en altura' },
      ],
      new Map([
        ['u1', 'Carlos Quispe'],
        ['u2', 'Rosa Quispe'],
      ]),
      '2027-01-31',
    );
    expect(cuerpos).toEqual([
      { curso_id: 'c1', usuario_ids: ['u1', 'u2'], fecha_limite: '2027-01-31' },
      { curso_id: 'c2', usuario_ids: ['u1', 'u2'], fecha_limite: '2027-01-31' },
    ]);
    expect(r).toEqual([
      {
        curso: 'EPP',
        creadas: 1,
        omitidas: [{ nombre: 'Rosa Quispe', motivo: 'Ya está matriculado en este curso.' }],
        error: null,
      },
      { curso: 'Trabajos en altura', creadas: 2, omitidas: [], error: null },
    ]);
  });

  it('CP-PRO-07: con una sola persona, el 409 es su motivo y el siguiente curso sigue', async () => {
    api((url, init) => {
      const cuerpo = JSON.parse(init?.body as string) as { curso_id: string };
      if (url === '/v1/matriculas' && cuerpo.curso_id === 'c1') {
        return json(409, {
          error: { codigo: 'CONFLICTO', mensaje: 'Ya está matriculado en este curso.' },
        });
      }
      return json(201, { creadas: 1, matriculas: [], omitidas: [] });
    });
    const r = await asignarCursos(
      [
        { id: 'c1', titulo: 'EPP' },
        { id: 'c2', titulo: 'Altura' },
      ],
      new Map([['u1', 'Carlos Quispe']]),
      null,
    );
    expect(r[0]).toEqual({
      curso: 'EPP',
      creadas: 0,
      omitidas: [{ nombre: 'Carlos Quispe', motivo: 'Ya está matriculado en este curso.' }],
      error: null,
    });
    expect(r[1]?.creadas).toBe(1);
  });

  it('un 404 (fuera del alcance, RN-SEG-08) queda como error del curso, sin omitidos', async () => {
    api(() => json(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No existe.' } }));
    const r = await asignarCursos(
      [{ id: 'c1', titulo: 'EPP' }],
      new Map([
        ['u1', 'A'],
        ['u2', 'B'],
      ]),
      null,
    );
    expect(r).toEqual([{ curso: 'EPP', creadas: 0, omitidas: [], error: 'No existe.' }]);
  });
});

describe('Pantalla: «Último acceso» y selección (T-77 #422)', () => {
  const lista = {
    datos: [
      usuario('u1', 'Carlos', { ultimo_acceso: null }),
      usuario('u2', 'Rosa', { estado: 'invitado' }),
    ],
    total: 2,
    page: 1,
    por_pagina: 20,
  };

  it('muestra «Último acceso» y la barra con «Asignar cursos» y «Desactivar» al seleccionar', async () => {
    api((url) => (url.startsWith('/v1/usuarios?') ? json(200, lista) : undefined));
    render(<ListaUsuariosAdmin sedes={[]} areas={[]} puestos={[]} puedeGestionar />);
    const tabla = await screen.findByRole('table');
    expect(within(tabla).getByRole('columnheader', { name: 'Último acceso' })).toBeTruthy();
    expect(within(tabla).getAllByText('Nunca')).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Usuarios seleccionados' })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar a Carlos Quispe' }));
    const barra = screen.getByRole('region', { name: 'Usuarios seleccionados' });
    expect(within(barra).getByText('1 usuario seleccionado')).toBeTruthy();
    expect(within(barra).getByRole('button', { name: 'Asignar cursos' })).toBeTruthy();
    expect(within(barra).getByRole('button', { name: 'Desactivar' })).toBeTruthy();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar los usuarios de esta página' }),
    );
    expect(within(barra).getByText('2 usuarios seleccionados')).toBeTruthy();
    fireEvent.click(within(barra).getByRole('button', { name: 'Quitar selección' }));
    expect(screen.queryByRole('region', { name: 'Usuarios seleccionados' })).toBeNull();
  });

  it('sin matricula.gestionar (supervisor, admin de aseguradora) no hay casillas ni barra', async () => {
    api((url) => (url.startsWith('/v1/usuarios?') ? json(200, lista) : undefined));
    render(<ListaUsuariosAdmin sedes={[]} areas={[]} puestos={[]} puedeGestionar={false} />);
    await screen.findByRole('table');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('RN-USR-09: «Desactivar» en lote muestra quién no se pudo desactivar y por qué', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    api((url) => {
      if (url.startsWith('/v1/usuarios?')) return json(200, lista);
      if (url === '/v1/usuarios/u2/desactivar') {
        return json(409, { error: { codigo: 'CONFLICTO', mensaje: MENSAJE_RN_USR_09 } });
      }
      return json(200, {});
    });
    render(<ListaUsuariosAdmin sedes={[]} areas={[]} puestos={[]} puedeGestionar />);
    await screen.findByRole('table');
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar los usuarios de esta página' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => {
      expect(screen.getByText('Se desactivó a 1 usuario.')).toBeTruthy();
    });
    expect(screen.getByText(`Rosa Quispe: ${MENSAJE_RN_USR_09}`)).toBeTruthy();
    expect(confirmar).toHaveBeenCalledWith(
      '¿Desactivar a 2 usuarios? Ya no podrán ingresar; su historial se conserva.',
    );
  });

  it('«Asignar cursos» ofrece solo cursos publicados y muestra el resultado por curso', async () => {
    api((url) => {
      if (url.startsWith('/v1/usuarios?')) return json(200, lista);
      if (url === '/v1/cursos') {
        return json(200, {
          datos: [
            { id: 'c1', titulo: 'EPP', codigo: 'EPP-01', estado: 'publicado', propio: false },
            { id: 'c2', titulo: 'Borrador', codigo: 'B-01', estado: 'borrador', propio: true },
          ],
          total: 2,
        });
      }
      if (url === '/v1/matriculas') {
        return json(201, {
          creadas: 1,
          matriculas: [],
          omitidas: [
            {
              usuario_id: 'u2',
              nombre: 'Rosa Quispe',
              regla: 'RN-RUT-03',
              motivo: 'Ya aprobó este curso y sigue vigente.',
            },
          ],
        });
      }
      return undefined;
    });
    render(<ListaUsuariosAdmin sedes={[]} areas={[]} puestos={[]} puedeGestionar />);
    await screen.findByRole('table');
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Seleccionar los usuarios de esta página' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Asignar cursos' }));
    const ventana = await screen.findByRole('dialog', { name: 'Asignar cursos' });
    const epp = await within(ventana).findByRole('checkbox', { name: /EPP/ });
    expect(within(ventana).queryByText('Borrador')).toBeNull();
    fireEvent.click(epp);
    fireEvent.click(within(ventana).getByRole('button', { name: 'Asignar (1)' }));
    await waitFor(() => {
      expect(screen.getByText('EPP: 1 matriculado, 1 omitido.')).toBeTruthy();
    });
    expect(screen.getByText('Rosa Quispe: Ya aprobó este curso y sigue vigente.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Usuarios seleccionados' })).toBeNull();
  });
});

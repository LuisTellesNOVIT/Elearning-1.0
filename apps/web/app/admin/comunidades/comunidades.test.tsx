import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccionesPortal, Perfil } from '../../../components/portal-con-sesion';
import { supervisor } from '../../../pruebas/api-falsa';
import { PantallaDetalleComunidad } from './[id]/detalle-comunidad';
import type { Comunidad, ContenidoReportado, Miembro, Publicacion } from './api';
import { PantallaComunidadesAdmin } from './pantalla-comunidades';

/**
 * T-50 (#361, P-166 #351): pantallas de comunidades del admin con una API falsa. Cubren CP-COM-07
 * (% de lectura), CP-COM-09 (crear, moderadores, archivar), CP-COM-11 (cola de moderación) y los
 * permisos por rol: el supervisor solo ve la cola de su sede.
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

const empujar = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: empujar, replace: empujar }),
  usePathname: () => '/admin/comunidades',
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  empujar.mockReset();
});

const admin: Perfil = {
  ...supervisor,
  nombres: 'María',
  apellido_paterno: 'Torres',
  roles: ['admin_empresa'],
  permisos: ['comunidad.gestionar', 'comunidad.moderar', 'usuario.ver'],
};
const supervisorSede: Perfil = { ...supervisor, permisos: ['comunidad.moderar'] };

const ID_SST = '00000000-0000-4000-8000-0000000000c1';
const ID_LIMA = '00000000-0000-4000-8000-0000000000c2';
const NORMA = '00000000-0000-4000-8000-0000000000d1';
const JUAN = '00000000-0000-4000-8000-0000000000d2';
const CARLA = '00000000-0000-4000-8000-0000000000d3';

const comunidad = (cambios: Partial<Comunidad>): Comunidad => ({
  id: ID_SST,
  nombre: 'Brigada de emergencias',
  descripcion: null,
  tipo: 'tema',
  sede: null,
  curso: null,
  abierta: false,
  estado: 'activa',
  archivada_en: null,
  miembros: 10,
  sin_responder: 2,
  soy_miembro: false,
  modero: true,
  moderadores: [],
  tipos_permitidos: ['pregunta', 'anuncio', 'encuesta', 'evento', 'practica'],
  ...cambios,
});

const anuncio = (porcentaje: number, lecturas: number, miembros: number): Publicacion => ({
  id: '00000000-0000-4000-8000-0000000000e1',
  comunidad_id: ID_SST,
  tipo: 'anuncio',
  autor: { id: admin.id, nombre: 'María Torres', iniciales: 'MT', distintivo: 'Admin' },
  texto: 'Nuevo procedimiento de bloqueo y etiquetado.',
  estado: 'publicada',
  creado_en: '2026-12-10T15:00:00Z',
  imagen_url: null,
  curso: null,
  resuelta: false,
  mejor_respuesta_id: null,
  utiles: 0,
  marque_util: false,
  total_comentarios: 0,
  comentarios: [],
  encuesta: null,
  evento: null,
  anuncio: {
    requiere_confirmacion: true,
    leido: false,
    lecturas,
    miembros,
    porcentaje_lectura: porcentaje,
  },
  propia: true,
  puede_eliminar: true,
  puede_reportar: false,
  reportada: false,
});

const feed = (c: Comunidad, datos: Publicacion[]) => ({
  comunidad: c,
  datos,
  total: datos.length,
  page: 1,
  por_pagina: 50,
  conteos: {
    todo: datos.length,
    pregunta: 0,
    anuncio: datos.length,
    encuesta: 0,
    evento: 0,
    practica: 0,
    sin_responder: 0,
  },
});

const reportado = (cambios: Partial<ContenidoReportado>): ContenidoReportado => ({
  tipo: 'publicacion',
  id: '00000000-0000-4000-8000-0000000000f1',
  publicacion_id: '00000000-0000-4000-8000-0000000000f1',
  comunidad_id: ID_SST,
  comunidad: 'Brigada de emergencias',
  autor: { id: NORMA, nombre: 'Norma Quispe', iniciales: 'NQ', distintivo: null },
  texto: 'Vendo zapatos de seguridad baratos.',
  estado: 'oculta',
  reportes_abiertos: 3,
  motivos: ['spam'],
  ultimo_reporte_en: '2026-12-15T14:00:00Z',
  propio: false,
  ...cambios,
});

type Ruta = (metodo: string, url: string, cuerpo: unknown) => [number, unknown] | undefined;

/** API falsa por método y ruta; devuelve el espía con las llamadas. */
function api(responder: Ruta) {
  const espia = vi.fn((entrada: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const metodo = init?.method ?? 'GET';
    const cuerpo: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const r = responder(metodo, url, cuerpo) ?? [
      404,
      { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontrado.' } },
    ];
    if (r[0] === 204) return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(
      new Response(JSON.stringify(r[1]), {
        status: r[0],
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  vi.stubGlobal('fetch', espia);
  return espia;
}

const llamadas = (espia: ReturnType<typeof api>) =>
  espia.mock.calls.map(
    ([u, init]) =>
      `${init?.method ?? 'GET'} ${typeof u === 'string' ? u : u instanceof URL ? u.href : u.url}`,
  );

describe('T-50 · Comunidades del admin (#361)', () => {
  it('CP-COM-07: la lista muestra el % de lectura del último anuncio con confirmación', async () => {
    perfil.actual = admin;
    api((metodo, url) => {
      if (url === '/v1/comunidades?estado=activa') return [200, { datos: [comunidad({})] }];
      if (url.startsWith(`/v1/comunidades/${ID_SST}/publicaciones?tipo=anuncio`))
        return [200, feed(comunidad({}), [anuncio(40, 4, 10)])];
      if (url === '/v1/reportes-contenido') return [200, { datos: [] }];
      return metodo === 'GET' ? undefined : undefined;
    });
    render(<PantallaComunidadesAdmin />);
    const fila = await screen.findByRole('row', { name: /Brigada de emergencias/ });
    expect(within(fila).getByText('Tema · cerrada')).toBeTruthy();
    expect(await within(fila).findByText('40 %')).toBeTruthy();
    expect(within(fila).getByText('4 de 10 miembros')).toBeTruthy();
    expect(
      within(fila).getByRole('link', { name: 'Gestionar Brigada de emergencias' }),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Contenido reportado' })).toBeTruthy();
  });

  it('el supervisor ve solo la cola de moderación, sin pedir la lista del admin', async () => {
    perfil.actual = supervisorSede;
    const espia = api((_m, url) =>
      url === '/v1/reportes-contenido' ? [200, { datos: [] }] : undefined,
    );
    render(<PantallaComunidadesAdmin />);
    expect(
      await screen.findByText('No hay contenido reportado pendiente de revisión.'),
    ).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText('+ Nueva comunidad')).toBeNull();
    expect(llamadas(espia).some((l) => l.includes('/v1/comunidades'))).toBe(false);
  });

  it('CP-COM-11: «Descartar reportes» envía el PATCH y la lista se actualiza', async () => {
    perfil.actual = admin;
    let resuelto = false;
    const propio = reportado({
      id: '00000000-0000-4000-8000-0000000000f2',
      autor: { id: admin.id, nombre: 'María Torres', iniciales: 'MT', distintivo: 'Admin' },
      texto: 'Recuerden el simulacro del viernes.',
      propio: true,
      estado: 'publicada',
      reportes_abiertos: 1,
    });
    const espia = api((metodo, url, cuerpo) => {
      if (url === '/v1/comunidades?estado=activa') return [200, { datos: [] }];
      if (url === '/v1/reportes-contenido' && metodo === 'GET')
        return [200, { datos: resuelto ? [propio] : [reportado({}), propio] }];
      if (url === '/v1/reportes-contenido' && metodo === 'PATCH') {
        expect(cuerpo).toEqual({ publicacion_id: reportado({}).id, estado: 'descartado' });
        resuelto = true;
        return [200, { resueltos: 3, estado_contenido: 'publicada' }];
      }
      return undefined;
    });
    render(<PantallaComunidadesAdmin />);
    fireEvent.click(screen.getByRole('tab', { name: 'Contenido reportado' }));
    const lista = await screen.findByRole('list', { name: 'Contenido reportado' });
    expect(within(lista).getByText(/3 reportes abiertos: Spam o publicidad/)).toBeTruthy();
    expect(within(lista).getByText('Oculto')).toBeTruthy();
    // Nadie resuelve los reportes de lo suyo (decisión #113).
    expect(within(lista).getByText('Es tu contenido: lo revisa otro moderador.')).toBeTruthy();
    expect(
      within(lista).queryByRole('button', { name: /Descartar reportes: publicación de María/ }),
    ).toBeNull();
    fireEvent.click(
      within(lista).getByRole('button', {
        name: 'Descartar reportes: publicación de Norma Quispe',
      }),
    );
    expect(
      await screen.findByText(
        'Listo: descartaste los reportes y el contenido se muestra de nuevo.',
      ),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText('Vendo zapatos de seguridad baratos.')).toBeNull();
    });
    expect(llamadas(espia)).toContain('PATCH /v1/reportes-contenido');
  });

  it('CP-COM-09: crear una comunidad de tema abre su detalle', async () => {
    perfil.actual = admin;
    api((metodo, url, cuerpo) => {
      if (url === '/v1/comunidades?estado=activa') return [200, { datos: [] }];
      if (url === '/v1/reportes-contenido') return [200, { datos: [] }];
      if (url === '/v1/comunidades' && metodo === 'POST') {
        expect(cuerpo).toEqual({
          nombre: 'Brigada de emergencias',
          descripcion: null,
          tipo: 'tema',
          abierta: false,
        });
        return [201, comunidad({})];
      }
      return undefined;
    });
    render(<PantallaComunidadesAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: '+ Nueva comunidad' }));
    fireEvent.change(screen.getByLabelText(/Nombre/), {
      target: { value: '  Brigada de emergencias ' },
    });
    fireEvent.click(screen.getByLabelText(/Abierta/));
    fireEvent.click(screen.getByRole('button', { name: 'Crear comunidad' }));
    await waitFor(() => {
      expect(empujar).toHaveBeenCalledWith(`/admin/comunidades/${ID_SST}`);
    });
  });

  it('crear sin nombre muestra el mensaje de la API bajo el campo (422)', async () => {
    perfil.actual = admin;
    api((metodo, url) => {
      if (url === '/v1/comunidades?estado=activa') return [200, { datos: [] }];
      if (url === '/v1/reportes-contenido') return [200, { datos: [] }];
      if (url === '/v1/comunidades' && metodo === 'POST')
        return [
          422,
          {
            error: {
              codigo: 'VALIDACION',
              mensaje: 'Revisa los datos.',
              fields: [{ campo: 'nombre', mensaje: 'Escribe el nombre de la comunidad.' }],
            },
          },
        ];
      return undefined;
    });
    render(<PantallaComunidadesAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: '+ Nueva comunidad' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear comunidad' }));
    expect(await screen.findByText('Escribe el nombre de la comunidad.')).toBeTruthy();
    expect(empujar).not.toHaveBeenCalled();
  });

  it('con 403 en la primera carga queda solo la alerta, sin «Cargando comunidades…» (#343)', async () => {
    perfil.actual = admin;
    api(() => [
      403,
      { error: { codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' } },
    ]);
    render(<PantallaComunidadesAdmin />);
    expect(
      (await screen.findAllByText('No tienes permiso para realizar esta acción.')).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('Cargando comunidades…')).toBeNull();
    expect(screen.queryByText('Cargando contenido reportado…')).toBeNull();
  });
});

describe('T-50 · Detalle de una comunidad (#361)', () => {
  const miembros: Miembro[] = [
    { usuario_id: JUAN, nombre: 'Juan Pérez', sede: 'Planta Lima', rol: 'miembro' },
    { usuario_id: NORMA, nombre: 'Norma Quispe', sede: 'Planta Lima', rol: 'miembro' },
  ];

  it('CP-COM-09: nombra moderador a un miembro y agrega a otro en una cerrada de tema', async () => {
    perfil.actual = admin;
    let lista = miembros;
    const espia = api((metodo, url, cuerpo) => {
      if (url.startsWith(`/v1/comunidades/${ID_SST}/publicaciones?tipo=anuncio`))
        return [200, feed(comunidad({ miembros: lista.length }), [anuncio(40, 4, 10)])];
      if (url === `/v1/comunidades/${ID_SST}/miembros` && metodo === 'GET')
        return [200, { datos: lista }];
      if (url === `/v1/comunidades/${ID_SST}/moderadores` && metodo === 'POST') {
        expect(cuerpo).toEqual({ usuario_id: NORMA });
        lista = lista.map((m) => (m.usuario_id === NORMA ? { ...m, rol: 'moderador' } : m));
        return [201, { datos: lista.filter((m) => m.rol === 'moderador') }];
      }
      if (url.startsWith('/v1/usuarios?'))
        return [
          200,
          {
            datos: [
              {
                id: CARLA,
                nombres: 'Carla',
                apellido_paterno: 'Huamán',
                nro_documento: '45678912',
                estado: 'activo',
                sede: null,
              },
              {
                id: JUAN,
                nombres: 'Juan',
                apellido_paterno: 'Pérez',
                nro_documento: '41234567',
                estado: 'activo',
                sede: null,
              },
            ],
          },
        ];
      if (url === `/v1/comunidades/${ID_SST}/miembros` && metodo === 'POST') {
        expect(cuerpo).toEqual({ usuario_id: CARLA });
        lista = [
          ...lista,
          { usuario_id: CARLA, nombre: 'Carla Huamán', sede: null, rol: 'miembro' },
        ];
        return [201, { datos: lista }];
      }
      return undefined;
    });
    render(<PantallaDetalleComunidad id={ID_SST} />);
    expect(
      await screen.findByRole('heading', { name: 'Brigada de emergencias', level: 2 }),
    ).toBeTruthy();
    // CP-COM-07: el admin ve el % de lectura en el anuncio.
    expect(screen.getByText(/40 % de lectura · 4 de 10 miembros/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Nombrar moderador: Norma Quispe' }));
    expect(
      await screen.findByText('Norma Quispe ahora es moderador de la comunidad.'),
    ).toBeTruthy();
    const fila = await screen.findByRole('row', { name: /Norma Quispe/ });
    expect(within(fila).getByText('Moderador')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Agregar miembro'), { target: { value: 'Carla' } });
    const encontrados = await screen.findByRole('list', { name: 'Usuarios encontrados' });
    // Juan ya es miembro: no se ofrece.
    expect(within(encontrados).queryByText('Juan Pérez')).toBeNull();
    fireEvent.click(
      within(encontrados).getByRole('button', { name: 'Agregar a la comunidad: Carla Huamán' }),
    );
    expect(await screen.findByText('Carla Huamán ahora es miembro de la comunidad.')).toBeTruthy();
    expect(llamadas(espia)).toContain(`POST /v1/comunidades/${ID_SST}/miembros`);
  });

  it('una comunidad de sede no ofrece agregar ni quitar miembros (se arman solos)', async () => {
    perfil.actual = admin;
    const lima = comunidad({
      id: ID_LIMA,
      nombre: 'Planta Lima',
      tipo: 'sede',
      sede: { id: '00000000-0000-4000-8000-0000000000aa', nombre: 'Planta Lima' },
    });
    api((metodo, url) => {
      if (url.startsWith(`/v1/comunidades/${ID_LIMA}/publicaciones`)) return [200, feed(lima, [])];
      if (url === `/v1/comunidades/${ID_LIMA}/miembros`) return [200, { datos: miembros }];
      return metodo === 'GET' ? undefined : undefined;
    });
    render(<PantallaDetalleComunidad id={ID_LIMA} />);
    expect(
      await screen.findByText(/usuarios activos de Planta Lima y se actualizan solos/),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Agregar miembro')).toBeNull();
    expect(screen.queryByRole('button', { name: /Quitar de la comunidad/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Nombrar moderador/ })).toHaveLength(2);
  });

  it('nombrar moderador con error muestra el mensaje de la API (422)', async () => {
    perfil.actual = admin;
    api((metodo, url) => {
      if (url.startsWith(`/v1/comunidades/${ID_SST}/publicaciones`))
        return [200, feed(comunidad({}), [])];
      if (url === `/v1/comunidades/${ID_SST}/miembros`) return [200, { datos: miembros }];
      if (url.endsWith('/moderadores') && metodo === 'POST')
        return [
          422,
          {
            error: {
              codigo: 'VALIDACION',
              mensaje: 'Solo un miembro de la comunidad puede ser moderador.',
            },
          },
        ];
      return undefined;
    });
    render(<PantallaDetalleComunidad id={ID_SST} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nombrar moderador: Juan Pérez' }));
    expect(
      await screen.findByText('Solo un miembro de la comunidad puede ser moderador.'),
    ).toBeTruthy();
  });

  it('CP-COM-09 / CP-COM-14: archivar pide confirmación y la archivada solo se reactiva', async () => {
    perfil.actual = admin;
    let estado: Comunidad['estado'] = 'activa';
    const espia = api((metodo, url) => {
      if (url.startsWith(`/v1/comunidades/${ID_SST}/publicaciones`))
        return [200, feed(comunidad({ estado }), [])];
      if (url === `/v1/comunidades/${ID_SST}/miembros`) return [200, { datos: miembros }];
      if (url === `/v1/comunidades/${ID_SST}` && metodo === 'DELETE') {
        estado = 'archivada';
        return [200, comunidad({ estado })];
      }
      return undefined;
    });
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<PantallaDetalleComunidad id={ID_SST} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Archivar' }));
    expect(confirmar).toHaveBeenCalledOnce();
    expect(
      await screen.findByText(
        'Comunidad archivada: ya no la ven los trabajadores ni los supervisores.',
      ),
    ).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Reactivar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Nombrar moderador/ })).toBeNull();
    expect(screen.queryByLabelText('Agregar miembro')).toBeNull();
    expect(llamadas(espia)).toContain(`DELETE /v1/comunidades/${ID_SST}`);
  });

  it('otra empresa: el 404 de la API se muestra sin datos de la comunidad (decisión #9)', async () => {
    perfil.actual = admin;
    api(() => [
      404,
      { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que buscas.' } },
    ]);
    render(<PantallaDetalleComunidad id={ID_SST} />);
    expect(await screen.findByText('No encontramos lo que buscas.')).toBeTruthy();
    expect(screen.queryByText('Cargando comunidad…')).toBeNull();
  });
});

describe('T-52 · Foco del teclado al abrir y cerrar formularios (WCAG 2.4.3, #366 B3)', () => {
  it('«+ Nueva comunidad» lleva el foco a «Nombre» y «Cancelar» lo devuelve al botón', async () => {
    perfil.actual = admin;
    api((_metodo, url) => {
      if (url === '/v1/comunidades?estado=activa') return [200, { datos: [] }];
      if (url === '/v1/reportes-contenido') return [200, { datos: [] }];
      return undefined;
    });
    render(<PantallaComunidadesAdmin />);
    const boton = await screen.findByRole('button', { name: '+ Nueva comunidad' });
    boton.focus();
    fireEvent.click(boton);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /Nombre/ }));
    });
    expect(document.activeElement).not.toBe(document.body);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: '+ Nueva comunidad' }),
      );
    });
  });

  it('«Editar» lleva el foco a «Nombre»; «Cancelar» y «Guardar cambios» lo devuelven a «Editar»', async () => {
    perfil.actual = admin;
    api((metodo, url) => {
      if (url.startsWith(`/v1/comunidades/${ID_SST}/publicaciones?tipo=anuncio`))
        return [200, feed(comunidad({}), [])];
      if (url === `/v1/comunidades/${ID_SST}/miembros` && metodo === 'GET')
        return [200, { datos: [] }];
      if (url === `/v1/comunidades/${ID_SST}` && metodo === 'PATCH')
        return [200, comunidad({ nombre: 'Brigada de rescate' })];
      return undefined;
    });
    render(<PantallaDetalleComunidad id={ID_SST} />);
    const editar = () => screen.getByRole('button', { name: 'Editar' });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /Nombre/ }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(editar());
    });

    fireEvent.click(editar());
    const nombre = await screen.findByRole('textbox', { name: /Nombre/ });
    fireEvent.change(nombre, { target: { value: 'Brigada de rescate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Cambios guardados.')).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(editar());
    });
  });
});

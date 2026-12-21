/**
 * Ayudas de las pruebas de componentes (#343): una API falsa que responde por `fetch` y un portal
 * con sesión que entrega un perfil fijo, sin pedir GET /me.
 */
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import type { AccionesPortal, Perfil } from '../components/portal-con-sesion';

/** Mensaje del 403 `SIN_PERMISO` de la API (filtro de permisos, 07-api-rest.md). */
export const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción.';

export const supervisor: Perfil = {
  id: '00000000-0000-4000-8000-000000000001',
  nombres: 'Rosa',
  apellido_paterno: 'Huamán',
  roles: ['supervisor'],
  permisos: [],
  portal: 'admin',
  debe_cambiar_password: false,
  empresa: {
    id: '00000000-0000-4000-8000-000000000002',
    razon_social: 'Constructora Andina S.A.C.',
    nombre_portal: null,
    logo_url: null,
  },
};

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });

/**
 * Reemplaza `fetch`: las rutas de `exitos` (prefijo de `/v1…`) responden 200 con su cuerpo y todas
 * las demás, el 403 `SIN_PERMISO` (o el estado que se indique). Devuelve el espía.
 */
export function apiConError(
  estado = 403,
  exitos: Record<string, unknown> = {},
): ReturnType<typeof vi.fn> {
  const espia = vi.fn((entrada: RequestInfo | URL) => {
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const exito = Object.entries(exitos).find(([ruta]) => url.startsWith(`/v1${ruta}`));
    if (exito) return Promise.resolve(json(200, exito[1]));
    return Promise.resolve(
      json(estado, {
        error:
          estado === 403
            ? { codigo: 'SIN_PERMISO', mensaje: MENSAJE_SIN_PERMISO }
            : { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error. Inténtalo de nuevo.' },
      }),
    );
  });
  vi.stubGlobal('fetch', espia);
  return espia;
}

const acciones: AccionesPortal = {
  actualizarEmpresa: () => undefined,
  cerrarSesion: () => undefined,
  actualizarFoto: () => undefined,
};

/** Sustituto de `PortalConSesion` para `vi.mock`: entrega el perfil del supervisor. */
export function PortalConSesion({
  children,
}: {
  children: (perfil: Perfil, acciones: AccionesPortal) => ReactNode;
}) {
  return <>{children(supervisor, acciones)}</>;
}

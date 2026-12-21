/**
 * Portal con sesión de la consola para las pruebas de componentes (T-70 #411): entrega un admin de
 * aseguradora sin empresa y anota el portal que pidió la pantalla.
 */
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import type { AccionesPortal, Perfil } from '../components/portal-con-sesion';

export const EMPRESA_CLIENTE = '00000000-0000-4000-8000-0000000000a1';

export const adminAseguradora: Perfil = {
  id: '00000000-0000-4000-8000-0000000000a2',
  nombres: 'Lucía',
  apellido_paterno: 'Paredes',
  roles: ['admin_aseguradora'],
  // `encuesta.configurar`, `activacion.desbloquear`, `activacion.aprobar` y `charla.gestionar` no
  // son de la aseguradora (el desbloqueo sí es del superadmin): están para probar que la consola no
  // los usa (T-70 #411, T-72 #413).
  permisos: [
    'calificacion.ver',
    'calificacion.exportar',
    'encuesta.ver_resultados',
    'encuesta.configurar',
    'matricula.gestionar',
    'empresa.configurar',
    'activacion.ver',
    'activacion.kit',
    'reporte.exportar',
    'activacion.desbloquear',
    'activacion.reenviar_enlace',
    'activacion.aprobar',
    'charla.gestionar',
  ],
  portal: 'consola',
  debe_cambiar_password: false,
  empresa: null,
};

/** Portales que pidieron las pantallas renderizadas. */
export const portalesPedidos: string[] = [];

const acciones: AccionesPortal = {
  actualizarEmpresa: () => undefined,
  cerrarSesion: () => undefined,
  actualizarFoto: () => undefined,
};

export function PortalConSesion({
  portal,
  children,
}: {
  portal: string;
  children: (perfil: Perfil, acciones: AccionesPortal) => ReactNode;
}) {
  portalesPedidos.push(portal);
  return <>{children(adminAseguradora, acciones)}</>;
}

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });

export interface Llamada {
  metodo: string;
  url: string;
  cuerpo: unknown;
}

/**
 * `fetch` falso: responde 200 con el cuerpo de la primera ruta (prefijo de `/v1…`, con su método si
 * la clave es «MÉTODO /ruta») y 404 a las demás. Anota cada llamada.
 */
export function apiFalsa(rutas: Record<string, unknown>): Llamada[] {
  const llamadas: Llamada[] = [];
  const falso = (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const metodo = (init?.method ?? 'GET').toUpperCase();
    const cuerpo = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    llamadas.push({ metodo, url, cuerpo });
    const ruta = Object.entries(rutas).find(([clave]) => {
      const [m, r] = clave.includes(' ') ? clave.split(' ') : ['GET', clave];
      return m === metodo && url.startsWith(`/v1${r}`);
    });
    if (ruta) return Promise.resolve(json(200, ruta[1]));
    return Promise.resolve(
      json(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos lo que buscas.' } }),
    );
  };
  vi.stubGlobal('fetch', vi.fn(falso));
  return llamadas;
}

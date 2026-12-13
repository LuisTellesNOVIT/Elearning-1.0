/**
 * Cliente de la API para la administración de usuarios (HU-A02, #60). El navegador llama a `/v1`
 * en el mismo dominio (next.config.ts y vercel.json).
 *
 * Sesión: mientras no exista el inicio de sesión (#59), la sesión de pruebas se toma del
 * almacenamiento local (`novit.sesion-prueba`, el id del usuario) y viaja en la cabecera
 * `x-sesion-prueba`. La API solo la acepta con SESION_PRUEBAS=habilitada, nunca en producción.
 */

export const CLAVE_SESION_PRUEBA = 'novit.sesion-prueba';

export interface CampoConError {
  campo: string;
  mensaje: string;
}

export class ErrorApi extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
    readonly campos: readonly CampoConError[] = [],
  ) {
    super(mensaje);
  }

  /** Mensaje del campo (p. ej. `email`) para mostrarlo bajo su control. */
  campo(nombre: string): string | null {
    return this.campos.find((c) => c.campo === nombre)?.mensaje ?? null;
  }
}

export function sesionPrueba(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(CLAVE_SESION_PRUEBA);
}

interface CuerpoError {
  error?: { codigo?: string; mensaje?: string; fields?: CampoConError[] };
}

export async function pedir<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const encabezados = new Headers(opciones.headers);
  const sesion = sesionPrueba();
  if (sesion !== null) encabezados.set('x-sesion-prueba', sesion);
  if (opciones.body !== undefined && !(opciones.body instanceof FormData)) {
    encabezados.set('content-type', 'application/json');
  }
  let respuesta: Response;
  try {
    respuesta = await fetch(`/v1${ruta}`, { ...opciones, headers: encabezados });
  } catch {
    throw new ErrorApi(
      0,
      'SIN_CONEXION',
      'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.',
    );
  }
  if (respuesta.status === 204) return undefined as T;
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const error = (cuerpo as CuerpoError | null)?.error;
    throw new ErrorApi(
      respuesta.status,
      error?.codigo ?? 'ERROR',
      error?.mensaje ?? 'Ocurrió un error. Inténtalo de nuevo.',
      error?.fields ?? [],
    );
  }
  return cuerpo as T;
}

export const enviarJson = (metodo: 'POST' | 'PATCH', cuerpo: unknown): RequestInit => ({
  method: metodo,
  body: JSON.stringify(cuerpo),
});

// ── Tipos de las respuestas (07-api-rest.md §2 y §3) ────────────────────────

export type EstadoUsuario = 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
export type NivelPuesto = 'operativo' | 'supervision' | 'jefatura' | 'gerencia';

export interface Referencia {
  id: string;
  nombre: string;
}

export interface Usuario {
  id: string;
  empresa_id: string | null;
  tipo_documento: 'dni' | 'ce' | 'pasaporte';
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  estado: EstadoUsuario;
  origen: string;
  acepta_whatsapp: boolean;
  sede: Referencia | null;
  area: Referencia | null;
  puesto: (Referencia & { nivel: NivelPuesto }) | null;
  roles: { clave: string; sede_id: string | null; aprueba_activacion: boolean }[];
  ultimo_acceso: string | null;
  creado_en: string;
}

export interface ListaUsuarios {
  datos: Usuario[];
  total: number;
  page: number;
  por_pagina: number;
}

export interface Invitacion {
  expira_en: string;
  enviada_por_correo: boolean;
  enlace?: string;
}

export interface Sede extends Referencia {
  region: string | null;
  direccion: string | null;
  activa: boolean;
  usuarios_asignados: number;
}

export interface Area extends Referencia {
  usuarios_asignados: number;
}

export interface Puesto extends Referencia {
  nivel: NivelPuesto;
  alto_riesgo: boolean;
  usuarios_asignados: number;
}

export interface RolCatalogo {
  clave: string;
  nombre: string;
  permisos: string[];
}

export interface PermisoCatalogo {
  clave: string;
  modulo: string;
  descripcion: string;
}

export interface Importacion {
  id: string;
  estado: 'validando' | 'importada' | 'fallida';
  archivo: string;
  total_filas: number;
  creados: number;
  con_error: number;
  url_errores?: string | null;
  filas: { fila: number; estado: 'creado' | 'error'; errores: CampoConError[] }[];
}

// ── Textos de la interfaz ───────────────────────────────────────────────────

export const ESTADOS: Record<
  EstadoUsuario,
  { etiqueta: string; tono: 'exito' | 'info' | 'advertencia' | 'error' | 'neutro' }
> = {
  pre_matriculado: { etiqueta: 'Pre-matriculado', tono: 'neutro' },
  invitado: { etiqueta: 'Invitado', tono: 'info' },
  activo: { etiqueta: 'Activo', tono: 'exito' },
  bloqueado: { etiqueta: 'Bloqueado', tono: 'advertencia' },
  inactivo: { etiqueta: 'Inactivo', tono: 'error' },
};

export const NIVELES: Record<NivelPuesto, string> = {
  operativo: 'Operativo',
  supervision: 'Supervisión',
  jefatura: 'Jefatura',
  gerencia: 'Gerencia',
};

export const ROLES: Record<string, string> = {
  trabajador: 'Trabajador',
  supervisor: 'Supervisor',
  admin_empresa: 'Admin empresa',
  admin_aseguradora: 'Admin aseguradora',
  superadmin: 'Superadmin NOVIT',
};

export const ORIGENES: Record<string, string> = {
  manual: 'Alta manual',
  importacion: 'Importación',
  emifast: 'Emifast',
  sso: 'SSO',
  solicitud: 'Solicitud de acceso',
};

export function nombreCompleto(
  u: Pick<Usuario, 'nombres' | 'apellido_paterno' | 'apellido_materno'>,
): string {
  return [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');
}

export function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

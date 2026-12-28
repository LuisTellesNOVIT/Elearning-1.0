/**
 * Cliente de la API para la administración de usuarios (HU-A02, #60). El navegador llama a `/v1`
 * en el mismo dominio (next.config.ts y vercel.json), con el token de acceso del inicio de sesión
 * (HU-T01, #59; #139). Sin sesión, la API responde 401.
 */
import { cabeceraCompania } from '../../../lib/compania';
import { tomarPrecarga } from '../../../lib/precarga';
import { tokenVigente } from '../../../lib/sesion';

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

interface CuerpoError {
  error?: { codigo?: string; mensaje?: string; fields?: CampoConError[] };
}

export async function pedir<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const encabezados = new Headers(opciones.headers);
  const sesion = await tokenVigente();
  if (sesion !== null) encabezados.set('authorization', `Bearer ${sesion.token}`);
  for (const [n, v] of Object.entries(cabeceraCompania())) encabezados.set(n, v);
  if (opciones.body !== undefined && !(opciones.body instanceof FormData)) {
    encabezados.set('content-type', 'application/json');
  }
  let respuesta: Response;
  try {
    // #400 y T-89 (#465): el GET que la pantalla hace al abrir puede venir ya pedido por el guion en
    // línea (PrecargaApi), como en llamarApi.
    const precargada =
      (opciones.method ?? 'GET') === 'GET' && opciones.body === undefined
        ? await tomarPrecarga(ruta, sesion?.token)
        : null;
    if (precargada && precargada.estado === 0) throw new Error('sin red');
    respuesta = precargada
      ? new Response(precargada.estado === 204 ? null : precargada.texto, {
          status: precargada.estado,
        })
      : await fetch(`/v1${ruta}`, {
          ...opciones,
          headers: encabezados,
          credentials: 'same-origin',
        });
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

export const enviarJson = (metodo: 'POST' | 'PATCH' | 'PUT', cuerpo: unknown): RequestInit => ({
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
  /** «Reenviar invitación» y «Copiar enlace»: invitado, o admin activo sin contraseña (P-168 #368). */
  puede_reenviar_invitacion: boolean;
}

export type EstadoCurso =
  'aprobado' | 'por_vencer' | 'vencido' | 'desaprobado' | 'en_curso' | 'no_iniciado';

/** Un curso de la persona en «Ver perfil» (T-81 #436): la fila de Calificaciones. */
export interface MatriculaDeUsuario {
  id: string;
  curso: { id: string; titulo: string };
  estado: { codigo: EstadoCurso; etiqueta: string };
  obligatorio: boolean;
  avance_pct: number;
  nota_final: number | null;
  fecha_limite: string | null;
  vence_en: string | null;
  certificado_revocado: boolean;
  recertificacion: { estado: { codigo: EstadoCurso; etiqueta: string }; avance_pct: number } | null;
}

/** Usuario de la lista con su «Avance»: promedio de sus cursos; null sin cursos (P-178 #433). */
export interface UsuarioConAvance extends Usuario {
  avance_pct: number | null;
}

/** GET /usuarios/{id} (T-81 #436). */
export interface PerfilUsuario extends UsuarioConAvance {
  /** Foto de perfil con URL firmada (P-185 #464); null sin foto. */
  foto_url?: string | null;
  matriculas: MatriculaDeUsuario[];
  /** Solo para una empresa cliente de una IAFAS, sin los cursos (RN-SEG-15). */
  cursos_asignados?: number;
  cursos_terminados?: number;
}

export interface ListaUsuarios {
  datos: UsuarioConAvance[];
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

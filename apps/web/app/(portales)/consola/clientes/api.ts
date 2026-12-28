/**
 * Cliente de `/v1/empresas` para la consola de clientes (HU-S01 #90; 07-api-rest.md §2, P-136 #257,
 * P-156 #320, P-160 #330). Usa el mismo `pedir` de la administración: `/v1` en el mismo dominio con
 * el token del inicio de sesión.
 */
import {
  ETIQUETAS_ESTADO_EMPRESA,
  ETIQUETAS_ORIGEN,
  ETIQUETAS_RUBRO,
  type EstadoEmpresa,
  type OrigenEmpresa,
  type RubroEmpresa,
} from '@novit/reglas';
import {
  enviarJson,
  ErrorApi,
  type EstadoUsuario,
  type Invitacion,
  pedir,
} from '../../../admin/usuarios/api';

export { ErrorApi };

export interface Cumplimiento {
  asignados: number;
  cumplen: number;
  porcentaje: number | null;
}

export interface IndicadoresCliente {
  usuarios_activos: number;
  usuarios_ingreso_30d: number;
  porcentaje_ingreso_30d: number | null;
  cumplimiento: Cumplimiento;
}

export interface FilaCliente {
  id: string;
  tipo?: TipoEmpresa;
  razon_social: string;
  /** Nulos en un plan de salud (T-172 #625). */
  ruc: string | null;
  rubro: RubroEmpresa | null;
  origen: OrigenEmpresa;
  estado: EstadoEmpresa;
  usuarios_activos: number;
  porcentaje_ingreso_30d: number | null;
  porcentaje_cumplimiento: number | null;
  creado_en: string;
}

export interface ListaClientes {
  indicadores: IndicadoresCliente & { clientes_activos: number };
  datos: FilaCliente[];
  total: number;
  pagina: number;
  por_pagina: number;
  aseguradoras: { id: string; razon_social: string }[];
}

/** RN-ORG-02 (T-172 #625): una compañía de salud tiene planes y también empresas cliente. */
export type TipoEmpresa = 'cliente' | 'plan_salud';

export interface FiltrosClientes {
  tipo?: string;
  estado?: string;
  rubro?: string;
  origen?: string;
  q?: string;
  page?: number;
}

export interface AdminEmpresa {
  id: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  estado: EstadoUsuario;
  /** «Reenviar invitación» y «Copiar enlace»: invitado, o activo sin contraseña (P-168 #368). */
  puede_reenviar_invitacion: boolean;
}

export interface DetalleCliente {
  id: string;
  razon_social: string;
  /** Nulos en un plan de salud (T-172 #625). */
  ruc: string | null;
  rubro: RubroEmpresa | null;
  origen: OrigenEmpresa;
  estado: EstadoEmpresa;
  creado_en: string;
  indicadores: IndicadoresCliente;
  admins: AdminEmpresa[];
  poliza_vigente: {
    numero: string;
    vigencia_desde: string;
    vigencia_hasta: string;
    trabajadores_planilla: number;
  } | null;
  puede_nombrar_admin: boolean;
}

export interface DatosAdmin {
  tipo_documento: string;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
}

export interface AdminNombrado {
  usuario_id: string;
  estado: EstadoUsuario;
  email: string;
  cuenta_existente: boolean;
  invitacion: { expira_en: string; enviada_por_correo: boolean } | null;
}

export interface NuevoCliente {
  ruc: string;
  razon_social: string;
  rubro: string;
  aseguradora_id?: string;
  admin: DatosAdmin;
}

function consulta(f: FiltrosClientes): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v !== undefined && v !== '' && v !== null) p.set(k, String(v));
  }
  const texto = p.toString();
  return texto === '' ? '' : `?${texto}`;
}

export const apiClientes = {
  listar: (f: FiltrosClientes) => pedir<ListaClientes>(`/empresas${consulta(f)}`),
  detalle: (id: string) => pedir<DetalleCliente>(`/empresas/${id}`),
  /** Roles de la sesión: la cabecera del cliente muestra «Certificados» solo al superadmin (T-71). */
  roles: () => pedir<{ roles: string[] }>('/me').then((p) => p.roles),
  crear: (datos: NuevoCliente) =>
    pedir<{ empresa: FilaCliente; admin: AdminNombrado }>('/empresas', enviarJson('POST', datos)),
  suspender: (id: string, accion: 'suspender' | 'reactivar', motivo?: string) =>
    pedir<{ id: string; estado: EstadoEmpresa }>(
      `/empresas/${id}/suspender`,
      enviarJson('POST', motivo === undefined ? { accion } : { accion, motivo }),
    ),
  nombrarAdmin: (id: string, datos: DatosAdmin) =>
    pedir<AdminNombrado>(`/empresas/${id}/admin`, enviarJson('POST', datos)),
  /** RN-USR-05 (P-168 #368): enlace nuevo de 7 días para el admin, por correo o para copiar. */
  reenviarInvitacion: (usuario: string, canal: 'correo' | 'copiar') =>
    pedir<Invitacion>(`/usuarios/${usuario}/reenviar-invitacion`, enviarJson('POST', { canal })),
};

export const RUBROS = Object.entries(ETIQUETAS_RUBRO).map(([valor, etiqueta]) => ({
  valor,
  etiqueta,
}));
export const ORIGENES = Object.entries(ETIQUETAS_ORIGEN).map(([valor, etiqueta]) => ({
  valor,
  etiqueta,
}));
export const ESTADOS_EMPRESA = (['activa', 'suspendida'] as const).map((valor) => ({
  valor,
  etiqueta: ETIQUETAS_ESTADO_EMPRESA[valor],
}));
export { ETIQUETAS_ESTADO_EMPRESA, ETIQUETAS_ORIGEN, ETIQUETAS_RUBRO };
export type { EstadoEmpresa };

export const TIPOS_DOCUMENTO = [
  { valor: 'dni', etiqueta: 'DNI' },
  { valor: 'ce', etiqueta: 'Carné de extranjería' },
  { valor: 'pasaporte', etiqueta: 'Pasaporte' },
];

const NUMERO = new Intl.NumberFormat('es-PE');
export const numero = (n: number): string => NUMERO.format(n);
export const porcentaje = (p: number | null): string => (p === null ? '—' : `${p} %`);

/** «2026-12-15T…» → «15/12/2026» en Lima. */
export function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** «2026-12-31» (fecha sin hora) → «31/12/2026». */
export function dia(iso: string): string {
  const [anio, mes, d] = iso.split('-');
  return `${d}/${mes}/${anio}`;
}

export const tonoEstado = (e: EstadoEmpresa): 'exito' | 'advertencia' | 'error' =>
  e === 'activa' ? 'exito' : e === 'suspendida' ? 'advertencia' : 'error';

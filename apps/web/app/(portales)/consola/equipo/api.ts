/**
 * Cliente de `/v1/consola/usuarios` (HU-S06 #325, P-157 #321; 07-api-rest.md §3). Usa el mismo
 * `pedir` de la administración: `/v1` en el mismo dominio con el token del inicio de sesión.
 */
import {
  enviarJson,
  ErrorApi,
  type EstadoUsuario,
  type Invitacion,
  pedir,
} from '../../../admin/usuarios/api';

export { ErrorApi };

export type RolEquipo = 'admin_aseguradora' | 'superadmin';

export interface AseguradoraEquipo {
  id: string;
  razon_social: string;
}

export interface MiembroEquipo {
  id: string;
  tipo_documento: string;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  rol: RolEquipo;
  aseguradora: AseguradoraEquipo | null;
  estado: EstadoUsuario;
  es_propio: boolean;
  ultimo_acceso: string | null;
  creado_en: string;
}

export interface ListaEquipo {
  datos: MiembroEquipo[];
  aseguradoras: AseguradoraEquipo[];
}

export interface NuevoMiembro {
  tipo_documento: string;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  rol: RolEquipo;
  aseguradora_id?: string;
}

export const ROLES_EQUIPO: Record<RolEquipo, string> = {
  admin_aseguradora: 'Admin aseguradora',
  superadmin: 'Superadmin NOVIT',
};

export const apiEquipo = {
  listar: () => pedir<ListaEquipo>('/consola/usuarios'),
  crear: (datos: NuevoMiembro) =>
    pedir<{ usuario: MiembroEquipo; invitacion: Invitacion }>(
      '/consola/usuarios',
      enviarJson('POST', datos),
    ),
  desactivar: (id: string) =>
    pedir<MiembroEquipo>(`/consola/usuarios/${id}/desactivar`, { method: 'POST' }),
  reenviar: (id: string) =>
    pedir<Invitacion>(`/consola/usuarios/${id}/reenviar-invitacion`, { method: 'POST' }),
};

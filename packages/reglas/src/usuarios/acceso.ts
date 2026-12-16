import { exito, fallo, type Resultado } from '../resultado.js';
import { ROLES_DE_EMPRESA } from './correo.js';

/** RN-USR-08 · 403 SIN_PERMISO. */
export const MENSAJE_PROPIO_ACCESO = 'No puedes cambiar tu propio acceso.';
/** RN-USR-09 · 409 CONFLICTO (decisión #109). */
export const MENSAJE_ULTIMO_ADMIN =
  'La empresa debe tener al menos un admin activo. Nombra a otro admin antes de quitar este.';
/**
 * RN-USR-08 · 409 CONFLICTO al desactivar al último superadmin activo (P-157 #321). Texto propuesto
 * por Luis, por confirmar en la puerta de la etapa 4 (#97).
 */
export const MENSAJE_ULTIMO_SUPERADMIN = 'Debe quedar al menos un superadmin activo.';
/** RN-USR-05 · 429 LIMITE (decisión #115). */
export const MENSAJE_LIMITE_REENVIO =
  'Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.';

/**
 * Mensajes que la especificación no fija: propuestos en la pregunta funcional de HU-A02 (#60).
 */
export const MENSAJE_SUPERVISOR_SIN_CORREO =
  'El rol supervisor solo se asigna a quien tiene correo verificado.';
export const MENSAJE_SUPERVISOR_SIN_SEDE = 'Elige la sede del supervisor.';
export const MENSAJE_APRUEBA_SOLO_SUPERVISOR =
  'Solo un supervisor puede tener habilitada la aprobación de solicitudes.';
export const MENSAJE_SIN_ROLES = 'Elige al menos un rol.';
export const MENSAJE_ROL_REPETIDO = 'Cada rol se asigna una sola vez.';
export const MENSAJE_SOLO_INVITADOS = 'Solo se reenvía la invitación a un usuario invitado.';
export const MENSAJE_TRANSICION_INVALIDA = 'El usuario no puede pasar a ese estado.';

/** RN-USR-05 · La invitación vence en 7 días (decisión #115). */
export const VIGENCIA_INVITACION_DIAS = 7;
/** RN-USR-05 · Un reenvío o «Copiar enlace» por hora (decisión #115). */
export const REENVIOS_POR_HORA = 1;

/** Estados del usuario (05, enum `usuario_estado`). */
export const ESTADOS_USUARIO = [
  'pre_matriculado',
  'invitado',
  'activo',
  'bloqueado',
  'inactivo',
] as const;
export type EstadoUsuario = (typeof ESTADOS_USUARIO)[number];

/** Transiciones de `usuario.estado` (08-maquinas-de-estado.md). */
export const TRANSICIONES_USUARIO: Readonly<Record<EstadoUsuario, readonly EstadoUsuario[]>> = {
  pre_matriculado: ['activo', 'inactivo'],
  invitado: ['activo', 'inactivo'],
  activo: ['bloqueado', 'inactivo'],
  bloqueado: ['activo', 'inactivo'],
  inactivo: ['activo'],
};

/** 08 · Una transición no listada responde 409 TRANSICION_INVALIDA. */
export function transicionUsuario(de: EstadoUsuario, a: EstadoUsuario): Resultado<EstadoUsuario> {
  if (!TRANSICIONES_USUARIO[de].includes(a)) {
    return fallo({
      regla: '08-maquinas-de-estado',
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJE_TRANSICION_INVALIDA,
    });
  }
  return exito(a);
}

/** Rol pedido en el alta o en la edición de un usuario de empresa. */
export interface RolSolicitado {
  clave: string;
  sede_id?: string | null;
  aprueba_activacion?: boolean;
}

export interface RolNormalizado {
  clave: (typeof ROLES_DE_EMPRESA)[number];
  sede_id: string | null;
  aprueba_activacion: boolean;
}

/**
 * RN-USR-08 y decisiones #38, #58 y #100 · Roles de un usuario de empresa:
 * - solo trabajador, supervisor y admin_empresa; admin_aseguradora y superadmin no se asignan
 *   desde una empresa (403 SIN_PERMISO);
 * - el supervisor lleva sede y solo se asigna a quien tiene correo verificado;
 * - `aprueba_activacion` solo para el supervisor; los demás roles no llevan sede.
 */
export function validarRoles(
  roles: readonly RolSolicitado[],
  correoVerificado: boolean,
): Resultado<RolNormalizado[]> {
  if (roles.length === 0) {
    return fallo({ regla: 'RN-USR-08', codigo: 'VALIDACION', mensaje: MENSAJE_SIN_ROLES });
  }
  const vistos = new Set<string>();
  const resultado: RolNormalizado[] = [];
  for (const rol of roles) {
    if (!(ROLES_DE_EMPRESA as readonly string[]).includes(rol.clave)) {
      return fallo({
        regla: 'RN-USR-08',
        codigo: 'SIN_PERMISO',
        mensaje: 'No tienes permiso para realizar esta acción.',
      });
    }
    if (vistos.has(rol.clave)) {
      return fallo({ regla: 'RN-USR-08', codigo: 'VALIDACION', mensaje: MENSAJE_ROL_REPETIDO });
    }
    vistos.add(rol.clave);
    const clave = rol.clave as RolNormalizado['clave'];
    const esSupervisor = clave === 'supervisor';
    if (esSupervisor && (rol.sede_id === undefined || rol.sede_id === null)) {
      return fallo({
        regla: 'RN-SEG-08',
        codigo: 'VALIDACION',
        mensaje: MENSAJE_SUPERVISOR_SIN_SEDE,
      });
    }
    if (esSupervisor && !correoVerificado) {
      return fallo({
        regla: 'RN-USR-03',
        codigo: 'VALIDACION',
        mensaje: MENSAJE_SUPERVISOR_SIN_CORREO,
      });
    }
    if (!esSupervisor && rol.aprueba_activacion === true) {
      return fallo({
        regla: 'RN-ACT-10',
        codigo: 'VALIDACION',
        mensaje: MENSAJE_APRUEBA_SOLO_SUPERVISOR,
      });
    }
    resultado.push({
      clave,
      sede_id: esSupervisor ? (rol.sede_id ?? null) : null,
      aprueba_activacion: esSupervisor && rol.aprueba_activacion === true,
    });
  }
  return exito(resultado);
}

/** ¿Cambian los roles? Compara clave, sede y aprobación sin importar el orden. */
export function rolesIguales(a: readonly RolNormalizado[], b: readonly RolNormalizado[]): boolean {
  const firma = (r: RolNormalizado) =>
    `${r.clave}|${r.sede_id ?? ''}|${String(r.aprueba_activacion)}`;
  const fa = a.map(firma).sort();
  const fb = b.map(firma).sort();
  return fa.length === fb.length && fa.every((f, i) => f === fb[i]);
}

/**
 * RN-USR-09 · ¿El cambio deja a la empresa sin admin_empresa activo? `otrosAdminsActivos` cuenta
 * los admins activos de la empresa sin el usuario que cambia. Solo importa si el usuario es hoy
 * un admin activo y deja de serlo (pierde el rol o pasa a inactivo).
 */
export function dejaSinAdmin(entrada: {
  esAdminActivoHoy: boolean;
  seguiraSiendoAdminActivo: boolean;
  otrosAdminsActivos: number;
}): Resultado<true> {
  if (
    entrada.esAdminActivoHoy &&
    !entrada.seguiraSiendoAdminActivo &&
    entrada.otrosAdminsActivos === 0
  ) {
    return fallo({ regla: 'RN-USR-09', codigo: 'CONFLICTO', mensaje: MENSAJE_ULTIMO_ADMIN });
  }
  return exito(true);
}

/** Roles del equipo de la consola (HU-S06 #325, P-157 #321): se crean en «Equipo», no en /usuarios. */
export const ROLES_DE_EQUIPO = ['admin_aseguradora', 'superadmin'] as const;
export type RolDeEquipo = (typeof ROLES_DE_EQUIPO)[number];

export function esRolDeEquipo(valor: unknown): valor is RolDeEquipo {
  return typeof valor === 'string' && (ROLES_DE_EQUIPO as readonly string[]).includes(valor);
}

/**
 * RN-USR-08 (P-157 #321) · ¿La desactivación deja a la plataforma sin superadmin activo?
 * `otrosSuperadminsActivos` cuenta los superadmin activos sin el que se desactiva. Solo importa si
 * hoy es un superadmin activo.
 */
export function dejaSinSuperadmin(entrada: {
  esSuperadminActivoHoy: boolean;
  otrosSuperadminsActivos: number;
}): Resultado<true> {
  if (entrada.esSuperadminActivoHoy && entrada.otrosSuperadminsActivos === 0) {
    return fallo({ regla: 'RN-USR-08', codigo: 'CONFLICTO', mensaje: MENSAJE_ULTIMO_SUPERADMIN });
  }
  return exito(true);
}

/**
 * RN-USR-05 (decisión #136; P-168 #368) · ¿Se le puede reenviar la invitación o «Copiar enlace»?
 * Al invitado, y al admin_empresa `activo` sin contraseña (solo con PIN): se autoactivó con el QR
 * antes de aceptar el enlace de «Nombrar admin» y sin contraseña no entra al portal admin. A
 * cualquier otro, 409 CONFLICTO con MENSAJE_SOLO_INVITADOS.
 */
export function admiteReenvioInvitacion(usuario: {
  estado: string;
  roles: readonly string[];
  tiene_contrasena: boolean;
}): boolean {
  if (usuario.estado === 'invitado') return true;
  return (
    usuario.estado === 'activo' &&
    !usuario.tiene_contrasena &&
    usuario.roles.includes('admin_empresa')
  );
}

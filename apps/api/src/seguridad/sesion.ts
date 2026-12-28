import type { Alcance, RolAsignado } from '@novit/reglas';
import type { Request } from 'express';

/**
 * Usuario autenticado de la solicitud. Lo deja en `request.sesion` la autenticación (JWT, historia
 * de inicio de sesión) antes de que corra el guard de alcance. Sin sesión, las rutas no públicas
 * responden 401 NO_AUTENTICADO.
 */
export interface SesionUsuario {
  usuario_id: string;
  /** Nulo para superadmin y admin_aseguradora. */
  empresa_id: string | null;
  /** Aseguradora del admin_aseguradora. */
  aseguradora_id: string | null;
  roles: RolAsignado[];
  /** sesion_acceso.id del token (#59): logout revoca esta sesión. */
  sesion_id?: string;
  /**
   * Primer ingreso: debe cambiar la contraseña (#59). Solo pasan las rutas marcadas con
   * @PermiteCambioPendiente() (pregunta #130, punto 1).
   */
  debe_cambiar_password?: boolean;
}

/** Compañía (aseguradora activa) que eligió el superadmin en la consola. */
export interface MarcaElegida {
  id: string;
  clave: string;
  tipo: 'seguros' | 'iafas';
}

/**
 * Alcance con el que el usuario ejerce el permiso de la ruta (RN-SEG-08). Lo calcula el guard y
 * los servicios lo usan para filtrar (`filtroDeAlcance`), comprobar un registro (`estaEnAlcance`)
 * y abrir la transacción con RLS (`contextoRls`).
 */
export interface AlcanceSolicitud {
  alcance: Alcance;
  usuario_id: string;
  empresa_id: string | null;
  aseguradora_id: string | null;
  /** Sedes del supervisor cuando el alcance es «sede» (CP-SEG-10); vacío en los demás. */
  sedes: string[];
  /** T-173 (#626): compañía con la que trabaja el superadmin (alcance «todo»); los demás no la tienen. */
  marca?: MarcaElegida;
  /** T-173 (#626): la solicitud solo lee; la RLS la limita a `marca` como si fuera de su aseguradora. */
  solo_marca?: boolean;
}

export interface SolicitudConSesion extends Request {
  sesion?: SesionUsuario;
  alcance?: AlcanceSolicitud;
}

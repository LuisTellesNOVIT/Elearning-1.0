import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  type Alcance,
  alcanceParaPermiso,
  alcanceParaRoles,
  type ClavePermiso,
  type RolSistema,
  sedesParaPermiso,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { marcaDeSolicitud } from '../marcas/marca-elegida.js';
import { nombraRegistroAjeno } from '../marcas/registro-ajeno.js';
import { noEncontrado, sinPermiso } from './alcance.js';
import {
  META_CAMBIO_PENDIENTE,
  META_PERMISO,
  META_PUBLICO,
  META_ROLES,
  META_SIN_MARCA,
  META_SOLO_MARCA,
} from './decoradores.js';
import type { AlcanceSolicitud, SesionUsuario, SolicitudConSesion } from './sesion.js';

/**
 * Guard global de rol y alcance (RN-SEG-08, RN-ORG-02). Por defecto niega:
 * - ruta @Publico(): pasa sin sesión;
 * - sin sesión: 401 NO_AUTENTICADO;
 * - @RequierePermiso(clave): el alcance es el mayor que dan los roles con esa clave;
 * - @RequiereRol(...roles): el alcance propio del rol permitido;
 * - sin permiso, sin rol permitido o sin declarar nada: 403 SIN_PERMISO.
 * T-173 (#626): el superadmin trabaja con una compañía a la vez (`marcaDeSolicitud`).
 * El alcance queda en `request.alcance`; los registros fuera de él responden 404 en los servicios.
 */
@Injectable()
export class GuardAlcance implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly bd: BaseDatos,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const destinos = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(META_PUBLICO, destinos) === true)
      return true;

    const solicitud = contexto.switchToHttp().getRequest<SolicitudConSesion>();
    const sesion = solicitud.sesion;
    if (sesion === undefined) {
      throw new ErrorApi('NO_AUTENTICADO', 'Debes iniciar sesión.', HttpStatus.UNAUTHORIZED);
    }
    // Primer ingreso (#59): hasta cambiar la contraseña solo pasan las rutas que lo permiten.
    if (
      sesion.debe_cambiar_password === true &&
      this.reflector.getAllAndOverride<boolean | undefined>(META_CAMBIO_PENDIENTE, destinos) !==
        true
    ) {
      throw new ErrorApi(
        'SIN_PERMISO',
        'Debes cambiar tu contraseña para continuar.',
        HttpStatus.FORBIDDEN,
      );
    }

    const permiso = this.reflector.getAllAndOverride<ClavePermiso | undefined>(
      META_PERMISO,
      destinos,
    );
    const roles = this.reflector.getAllAndOverride<RolSistema[] | undefined>(META_ROLES, destinos);

    let alcance: Alcance | null = null;
    let sedes: string[] = [];
    if (permiso !== undefined) {
      alcance = alcanceParaPermiso(sesion.roles, permiso);
      sedes = sedesParaPermiso(sesion.roles, permiso);
    } else if (roles !== undefined) {
      alcance = alcanceParaRoles(sesion.roles, roles);
      sedes = sedesDeRoles(sesion, roles);
    }
    if (alcance === null) throw sinPermiso();

    solicitud.alcance = construirAlcance(sesion, alcance, sedes);
    // Solo el superadmin elige compañía; para los demás la cabecera no cambia nada.
    if (alcance === 'todo') {
      const comun =
        this.reflector.getAllAndOverride<boolean | undefined>(META_SIN_MARCA, destinos) === true;
      const soloLee =
        this.reflector.getAllAndOverride<boolean | undefined>(META_SOLO_MARCA, destinos) === true;
      const marca = await marcaDeSolicitud(this.bd, solicitud, { comun, soloLee });
      const lee = !comun && (solicitud.method === 'GET' || soloLee);
      if (marca !== undefined) {
        // RN-ORG-02: no escribe en un registro de otra compañía; responde como si no existiera.
        if (
          solicitud.method !== 'GET' &&
          !lee &&
          (await nombraRegistroAjeno(this.bd, solicitud, marca.id))
        )
          throw noEncontrado();
        solicitud.alcance = { ...solicitud.alcance, marca, ...(lee ? { solo_marca: true } : {}) };
      }
    }
    return true;
  }
}

function sedesDeRoles(sesion: SesionUsuario, permitidos: readonly RolSistema[]): string[] {
  const sedes = sesion.roles
    .filter((r) => r.clave === 'supervisor' && permitidos.includes(r.clave) && r.sede_id !== null)
    .map((r) => r.sede_id as string);
  return [...new Set(sedes)].sort();
}

/**
 * Arma el alcance y comprueba que la sesión trae lo que ese alcance necesita. Una sesión
 * incoherente (admin de empresa sin empresa, supervisor sin sede…) no recibe alcance: falla cerrado.
 */
function construirAlcance(
  sesion: SesionUsuario,
  alcance: Alcance,
  sedes: string[],
): AlcanceSolicitud {
  const resultado: AlcanceSolicitud = {
    alcance,
    usuario_id: sesion.usuario_id,
    empresa_id: sesion.empresa_id,
    aseguradora_id: sesion.aseguradora_id,
    sedes: alcance === 'sede' ? sedes : [],
  };
  const coherente =
    alcance === 'todo' ||
    (alcance === 'aseguradora' && sesion.aseguradora_id !== null) ||
    (alcance === 'empresa' && sesion.empresa_id !== null) ||
    (alcance === 'propio' && sesion.empresa_id !== null) ||
    (alcance === 'sede' && sesion.empresa_id !== null && sedes.length > 0);
  if (!coherente) throw sinPermiso();
  return resultado;
}
